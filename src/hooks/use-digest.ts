"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DigestStatusResponse } from "@/app/api/digest/status/route";
import type { DigestResponse } from "@/lib/digest";
import type { InboxPeriod } from "@/lib/gmail";
import { formatRelativeSyncTime } from "@/lib/relative-time";

const POLL_INTERVAL_MS = 60_000;
const FOCUS_THROTTLE_MS = 10_000;
const CLOCK_TICK_MS = 30_000;

export type DigestError = {
  message: string;
  revoked?: boolean;
};

type DigestResult = {
  key: string;
  data: DigestResponse | null;
  error: DigestError | null;
};

export type UseDigestOptions = {
  initialLastSyncedAt?: string | null;
  initialSyncStatus?: string;
};

export type UseDigestReturn = {
  /** Período de análise selecionado. */
  period: InboxPeriod;
  /** Altera o período e cancela qualquer reclassificação pendente. */
  changePeriod: (p: InboxPeriod) => void;
  /** True enquanto a carga inicial ou troca de período ainda não chegou. */
  loading: boolean;
  /** True enquanto uma sincronização incremental está em andamento. */
  syncing: boolean;
  /** Status atual da sincronização (OK | SINCRONIZANDO | ERRO | DESVINCULADO). */
  syncStatus: string;
  /** Timestamp ISO da última sincronização concluída. */
  lastSyncedAt: string | null;
  /** Texto relativo atualizado ao vivo (ex.: "Atualizado há 3 min"). */
  relativeUpdatedLabel: string;
  data: DigestResponse | null;
  error: DigestError | null;
  /** Quantidade de novos e-mails detectados automaticamente pelo polling. */
  newEmailsNotice: number;
  /** Limpa o aviso de novos e-mails. */
  dismissNewEmailsNotice: () => void;
  /** Dispara POST /api/sync ("Atualizar agora") e atualiza o painel sem recarregar. */
  syncNow: () => Promise<void>;
  /** Recarrega os dados sem reclassificar. */
  triggerRefresh: () => void;
  /** Recarrega os dados forçando reclassificação pelo Gemini. */
  triggerReclassify: () => void;
};

export function useDigest(options?: UseDigestOptions): UseDigestReturn {
  const initialLastSyncedAt = options?.initialLastSyncedAt ?? null;
  const initialSyncStatus = options?.initialSyncStatus ?? "OK";

  const [period, setPeriod] = useState<InboxPeriod>("24h");
  const [refreshTick, setRefreshTick] = useState(0);
  const [reclassifyNext, setReclassifyNext] = useState(false);
  const [result, setResult] = useState<DigestResult | null>(null);
  const [syncing, setSyncing] = useState(initialSyncStatus === "SINCRONIZANDO");
  const [syncStatus, setSyncStatus] = useState<string>(initialSyncStatus);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(initialLastSyncedAt);
  const [liveError, setLiveError] = useState<DigestError | null>(null);
  const [notice, setNotice] = useState<{ period: InboxPeriod; count: number }>({
    period: "24h",
    count: 0,
  });
  const [clockNow, setClockNow] = useState(() => Date.now());

  const requestKey = `${period}:${refreshTick}:${reclassifyNext ? "1" : "0"}`;
  const loading = result?.key !== requestKey;
  const data = loading ? null : result.data;
  const error = liveError ?? (loading ? null : result.error);
  const newEmailsNotice = notice.period === period ? notice.count : 0;

  const knownEmailIdsRef = useRef<Set<string>>(new Set());
  const lastDigestFetchedAtRef = useRef<string | null>(initialLastSyncedAt);
  const lastSyncedAtRef = useRef<string | null>(initialLastSyncedAt);
  const lastStatusCheckMsRef = useRef<number>(0);
  const isSilentFetchingRef = useRef<boolean>(false);

  // Carga inicial, troca de período ou reclassificação
  useEffect(() => {
    const controller = new AbortController();
    knownEmailIdsRef.current = new Set();

    async function fetchDigest() {
      try {
        const res = reclassifyNext
          ? await fetch("/api/digest", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ period, reclassify: true }),
              cache: "no-store",
              signal: controller.signal,
            })
          : await fetch(`/api/digest?period=${period}`, {
              cache: "no-store",
              signal: controller.signal,
            });

        const body = (await res.json()) as DigestResponse & { error?: string; code?: string };

        if (controller.signal.aborted) return;

        if (!res.ok) {
          const revoked = res.status === 401 || body.code === "GMAIL_REVOKED";
          if (res.status !== 429) {
            setSyncStatus(revoked ? "DESVINCULADO" : "ERRO");
          }
          setLiveError(null);
          setResult({
            key: requestKey,
            data: null,
            error: {
              message: body.error ?? "Erro ao carregar resumo dos e-mails.",
              revoked,
            },
          });
          return;
        }

        knownEmailIdsRef.current = new Set(body.emails.map((e) => e.id));
        const nextSyncedAt = body.lastSyncedAt ?? body.generatedAt;
        lastDigestFetchedAtRef.current = body.generatedAt;
        lastSyncedAtRef.current = nextSyncedAt;

        setLiveError(null);
        setLastSyncedAt(nextSyncedAt);
        setSyncStatus(body.syncStatus ?? "OK");
        setClockNow(Date.now());
        setResult({ key: requestKey, data: body, error: null });
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
          return;
        }
        setLiveError(null);
        setResult({
          key: requestKey,
          data: null,
          error: { message: "Falha de conexão com o servidor local." },
        });
      }
    }

    void fetchDigest();
    return () => controller.abort();
  }, [period, requestKey, reclassifyNext]);

  const fetchSilentUpdate = useCallback(async () => {
    if (isSilentFetchingRef.current) return;
    isSilentFetchingRef.current = true;
    try {
      const res = await fetch(`/api/digest?period=${period}`, { cache: "no-store" });
      const body = (await res.json()) as DigestResponse & { error?: string; code?: string };

      if (!res.ok) {
        const revoked = res.status === 401 || body.code === "GMAIL_REVOKED";
        setSyncStatus(revoked ? "DESVINCULADO" : "ERRO");
        if (revoked) {
          setLiveError({
            message: body.error ?? "Acesso ao Gmail revogado. Reconecte sua conta.",
            revoked: true,
          });
        }
        return;
      }

      if (knownEmailIdsRef.current.size > 0) {
        let addedCount = 0;
        for (const email of body.emails) {
          if (!knownEmailIdsRef.current.has(email.id)) {
            addedCount++;
          }
        }
        if (addedCount > 0) {
          setNotice((prev) => ({
            period,
            count: (prev.period === period ? prev.count : 0) + addedCount,
          }));
        }
      }

      knownEmailIdsRef.current = new Set(body.emails.map((e) => e.id));
      const nextSyncedAt = body.lastSyncedAt ?? body.generatedAt;
      lastDigestFetchedAtRef.current = body.generatedAt;
      lastSyncedAtRef.current = nextSyncedAt;

      setLiveError(null);
      setLastSyncedAt(nextSyncedAt);
      setSyncStatus(body.syncStatus ?? "OK");
      setClockNow(Date.now());
      setResult((prev) => ({
        key: prev?.key ?? requestKey,
        data: body,
        error: null,
      }));
    } catch {
      // Silencioso em atualização em segundo plano
    } finally {
      isSilentFetchingRef.current = false;
    }
  }, [period, requestKey]);

  const checkStatus = useCallback(
    async (opts?: { force?: boolean }) => {
      const now = Date.now();
      if (!opts?.force && now - lastStatusCheckMsRef.current < FOCUS_THROTTLE_MS) {
        return;
      }
      if (isSilentFetchingRef.current) return;
      lastStatusCheckMsRef.current = now;

      try {
        const params = new URLSearchParams({ period });
        if (lastDigestFetchedAtRef.current) {
          params.set("since", lastDigestFetchedAtRef.current);
        }
        const res = await fetch(`/api/digest/status?${params.toString()}`, {
          cache: "no-store",
        });
        const body = (await res.json()) as DigestStatusResponse & {
          error?: string;
          code?: string;
        };

        if (!res.ok) {
          if (res.status === 401 || body.code === "GMAIL_REVOKED") {
            setSyncStatus("DESVINCULADO");
            setLiveError({
              message: body.error ?? "Acesso ao Gmail revogado. Reconecte sua conta.",
              revoked: true,
            });
          }
          return;
        }

        setSyncStatus(body.syncStatus);
        setSyncing(body.syncStatus === "SINCRONIZANDO");
        if (body.lastSyncedAt) {
          setLastSyncedAt(body.lastSyncedAt);
        }
        setClockNow(Date.now());

        const syncTimestampChanged =
          Boolean(body.lastSyncedAt) && body.lastSyncedAt !== lastSyncedAtRef.current;

        if (body.newEmailsCount > 0 || syncTimestampChanged) {
          await fetchSilentUpdate();
        }
      } catch {
        // Silencioso em polling de fundo
      }
    },
    [fetchSilentUpdate, period],
  );

  // Polling automático a cada 60 s + verificação ao voltar o foco para a aba (RF16)
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkStatus({ force: true });
      }
    }, POLL_INTERVAL_MS);

    const handleFocus = () => {
      void checkStatus();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkStatus();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [checkStatus]);

  // Atualiza rótulo relativo ("Atualizado há X min") a cada 30 s
  useEffect(() => {
    const clockId = window.setInterval(() => {
      setClockNow(Date.now());
    }, CLOCK_TICK_MS);
    return () => window.clearInterval(clockId);
  }, []);

  const changePeriod = useCallback((p: InboxPeriod) => {
    setNotice({ period: p, count: 0 });
    setLiveError(null);
    setReclassifyNext(false);
    setPeriod(p);
  }, []);

  const triggerRefresh = useCallback(() => {
    setLiveError(null);
    setReclassifyNext(false);
    setRefreshTick((n) => n + 1);
  }, []);

  const triggerReclassify = useCallback(() => {
    setNotice({ period, count: 0 });
    setLiveError(null);
    setReclassifyNext(true);
    setRefreshTick((n) => n + 1);
  }, [period]);

  const syncNow = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncStatus("SINCRONIZANDO");
    setLiveError(null);

    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        syncedAt?: string;
        syncStatus?: string;
        error?: string;
        code?: string;
      };

      if (!res.ok) {
        const revoked = res.status === 401 || body.code === "GMAIL_REVOKED";
        setSyncStatus(revoked ? "DESVINCULADO" : res.status === 429 ? "OK" : "ERRO");
        setLiveError({
          message: body.error ?? "Não foi possível sincronizar os e-mails.",
          revoked,
        });
        return;
      }

      if (body.syncedAt) {
        setLastSyncedAt(body.syncedAt);
      }
      setSyncStatus(body.syncStatus ?? "OK");

      if (data) {
        await fetchSilentUpdate();
      } else {
        setReclassifyNext(false);
        setRefreshTick((n) => n + 1);
      }
    } catch {
      setSyncStatus("ERRO");
      setLiveError({ message: "Falha de conexão ao sincronizar com o servidor local." });
    } finally {
      setSyncing(false);
    }
  }, [data, fetchSilentUpdate, period, syncing]);

  const dismissNewEmailsNotice = useCallback(() => {
    setNotice({ period, count: 0 });
  }, [period]);

  const relativeUpdatedLabel = formatRelativeSyncTime(lastSyncedAt, clockNow);

  return {
    period,
    changePeriod,
    loading,
    syncing,
    syncStatus,
    lastSyncedAt,
    relativeUpdatedLabel,
    data,
    error,
    newEmailsNotice,
    dismissNewEmailsNotice,
    syncNow,
    triggerRefresh,
    triggerReclassify,
  };
}
