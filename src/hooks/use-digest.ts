import { useEffect, useState } from "react";
import type { DigestResponse } from "@/lib/digest";
import type { InboxPeriod } from "@/lib/gmail";

type DigestError = { message: string; revoked?: boolean };

type DigestResult = {
  key: string;
  data: DigestResponse | null;
  error: DigestError | null;
};

export type UseDigestReturn = {
  /** Período de análise selecionado. */
  period: InboxPeriod;
  /** Altera o período e cancela qualquer reclassificação pendente. */
  changePeriod: (p: InboxPeriod) => void;
  /** True enquanto a resposta do servidor ainda não chegou. */
  loading: boolean;
  data: DigestResponse | null;
  error: DigestError | null;
  /** Recarrega os dados sem reclassificar. */
  triggerRefresh: () => void;
  /** Recarrega os dados forçando reclassificação pelo Gemini. */
  triggerReclassify: () => void;
};

export function useDigest(): UseDigestReturn {
  const [period, setPeriod] = useState<InboxPeriod>("24h");
  const [refreshTick, setRefreshTick] = useState(0);
  const [reclassifyNext, setReclassifyNext] = useState(false);
  const [result, setResult] = useState<DigestResult | null>(null);

  const requestKey = `${period}:${refreshTick}:${reclassifyNext ? "1" : "0"}`;
  const loading = result?.key !== requestKey;
  const data = loading ? null : result.data;
  const error = loading ? null : result.error;

  useEffect(() => {
    const controller = new AbortController();

    async function fetchDigest() {
      try {
        const url = reclassifyNext
          ? `/api/digest?period=${period}&reclassify=true`
          : `/api/digest?period=${period}`;

        const res = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });

        const body = (await res.json()) as DigestResponse & { error?: string; code?: string };

        if (controller.signal.aborted) return;

        if (!res.ok) {
          setResult({
            key: requestKey,
            data: null,
            error: {
              message: body.error ?? "Erro ao carregar resumo dos e-mails.",
              revoked: res.status === 401 || body.code === "GMAIL_REVOKED",
            },
          });
          return;
        }

        setResult({ key: requestKey, data: body, error: null });
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
          return;
        }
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

  const changePeriod = (p: InboxPeriod) => {
    setReclassifyNext(false);
    setPeriod(p);
  };

  const triggerRefresh = () => {
    setReclassifyNext(false);
    setRefreshTick((n) => n + 1);
  };

  const triggerReclassify = () => {
    setReclassifyNext(true);
    setRefreshTick((n) => n + 1);
  };

  return { period, changePeriod, loading, data, error, triggerRefresh, triggerReclassify };
}
