"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Importance } from "@/lib/rules";
import { normalizeSlug, type ImportanceSlugItem } from "@/lib/slug-utils";

type ImportanceSlugsModalProps = {
  open: boolean;
  slugs: ImportanceSlugItem[];
  onClose: () => void;
  onSlugsChange: (next: ImportanceSlugItem[]) => void;
  onReclassify: () => void;
};

const IMPORTANCE_OPTIONS: {
  value: Importance;
  label: string;
  activeClass: string;
  badgeClass: string;
  dotClass: string;
}[] = [
  {
    value: "ALTA",
    label: "Alta",
    activeClass: "border-rose-300 bg-rose-50 text-rose-700 ring-2 ring-rose-500/15",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
    dotClass: "bg-rose-500",
  },
  {
    value: "MEDIA",
    label: "Média",
    activeClass: "border-amber-300 bg-amber-50 text-amber-800 ring-2 ring-amber-500/15",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    dotClass: "bg-amber-500",
  },
  {
    value: "BAIXA",
    label: "Baixa",
    activeClass: "border-slate-300 bg-slate-100 text-slate-700 ring-2 ring-slate-400/15",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-600",
    dotClass: "bg-slate-400",
  },
];

const SUGGESTED_SLUGS: { slug: string; importance: Importance }[] = [
  { slug: "urgente", importance: "ALTA" },
  { slug: "fatura", importance: "ALTA" },
  { slug: "deploy-prod", importance: "ALTA" },
  { slug: "reuniao", importance: "MEDIA" },
  { slug: "newsletter", importance: "BAIXA" },
];

export function SettingsIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ImportanceSlugsModal({
  open,
  slugs,
  onClose,
  onSlugsChange,
  onReclassify,
}: ImportanceSlugsModalProps) {
  const [rawSlug, setRawSlug] = useState("");
  const [importance, setImportance] = useState<Importance>("ALTA");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const previewSlug = useMemo(() => normalizeSlug(rawSlug), [rawSlug]);

  const availableSuggestions = useMemo(() => {
    const existing = new Set(slugs.map((s) => s.slug));
    return SUGGESTED_SLUGS.filter((s) => !existing.has(s.slug));
  }, [slugs]);

  if (!open) return null;

  async function saveSlug(slugValue: string, targetImportance: Importance) {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/settings/slugs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: slugValue, importance: targetImportance }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        item?: ImportanceSlugItem;
        slugs?: ImportanceSlugItem[];
        error?: string;
      };

      if (!res.ok || !body.slugs) {
        setFeedback({
          type: "error",
          text: body.error ?? "Não foi possível salvar o slug.",
        });
        return false;
      }

      onSlugsChange(body.slugs);
      setHasChanges(true);
      setFeedback({
        type: "success",
        text: `Slug "${body.item?.slug ?? normalizeSlug(slugValue)}" salvo como prioridade ${targetImportance.toLowerCase()}.`,
      });
      return true;
    } catch {
      setFeedback({ type: "error", text: "Falha de conexão com o servidor local." });
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rawSlug.trim()) return;
    const ok = await saveSlug(rawSlug, importance);
    if (ok) {
      setRawSlug("");
    }
  }

  async function handleDelete(item: ImportanceSlugItem) {
    setFeedback(null);
    setDeletingId(item.id);
    try {
      const res = await fetch(`/api/settings/slugs?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const body = (await res.json()) as {
        ok?: boolean;
        slugs?: ImportanceSlugItem[];
        error?: string;
      };

      if (!res.ok || !body.slugs) {
        setFeedback({
          type: "error",
          text: body.error ?? "Não foi possível remover o slug.",
        });
        return;
      }

      onSlugsChange(body.slugs);
      setHasChanges(true);
      setFeedback({
        type: "success",
        text: `Slug "${item.slug}" removido.`,
      });
    } catch {
      setFeedback({ type: "error", text: "Falha de conexão com o servidor local." });
    } finally {
      setDeletingId(null);
    }
  }

  function handleReclassifyClick() {
    setHasChanges(false);
    onClose();
    onReclassify();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="slugs-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
              <SettingsIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 id="slugs-modal-title" className="text-base font-semibold text-slate-900">
                Configurar slugs de importância
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Adicione slugs (palavras-chave ou tópicos) para ajudar o Gemini a definir o nível de
                importância dos seus e-mails.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" strokeLinecap="round" />
              <line x1="6" y1="6" x2="18" y2="18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Add slug form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <div>
              <label htmlFor="importance-slug-input" className="block text-xs font-semibold text-slate-700">
                Novo slug
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="importance-slug-input"
                  type="text"
                  value={rawSlug}
                  onChange={(e) => setRawSlug(e.target.value)}
                  placeholder="Ex.: projeto-alpha, fatura-aws, cliente-vip"
                  maxLength={50}
                  autoFocus
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                />
                <button
                  type="submit"
                  disabled={submitting || previewSlug.length < 2}
                  className="shrink-0 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? "Salvando..." : "Adicionar"}
                </button>
              </div>
              {rawSlug.trim().length > 0 && (
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {previewSlug.length >= 2 ? (
                    <>
                      Será salvo como:{" "}
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-indigo-700">
                        {previewSlug}
                      </code>
                    </>
                  ) : (
                    <span className="text-amber-700">
                      Digite pelo menos 2 letras ou números para formar um slug válido.
                    </span>
                  )}
                </p>
              )}
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700">
                Importância sugerida ao Gemini
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {IMPORTANCE_OPTIONS.map((opt) => {
                  const selected = importance === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setImportance(opt.value)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        selected
                          ? opt.activeClass
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${opt.dotClass}`} />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </form>

          {feedback && (
            <div
              role={feedback.type === "error" ? "alert" : "status"}
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                feedback.type === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Suggestions */}
          {availableSuggestions.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Sugestões rápidas
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {availableSuggestions.map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    disabled={submitting}
                    onClick={() => void saveSlug(item.slug, item.importance)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-300 bg-slate-50/70 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
                  >
                    <span>+ {item.slug}</span>
                    <span className="text-[10px] text-slate-400">
                      ({item.importance.toLowerCase()})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Configured slugs list */}
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">
                Slugs ativos ({slugs.length})
              </p>
              {slugs.length > 0 && (
                <span className="text-[11px] text-slate-400">
                  Clique no nível para alterar a prioridade
                </span>
              )}
            </div>

            {slugs.length === 0 ? (
              <div className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center text-xs text-slate-500">
                Nenhum slug configurado ainda. Adicione palavras-chave acima para personalizar como
                o Gemini prioriza seus e-mails.
              </div>
            ) : (
              <ul className="mt-2 space-y-2">
                {slugs.map((item) => {
                  const style =
                    IMPORTANCE_OPTIONS.find((o) => o.value === item.importance) ??
                    IMPORTANCE_OPTIONS[0];
                  const isDeleting = deletingId === item.id;

                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 shadow-2xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className={`h-2 w-2 rounded-full ${style.dotClass}`} />
                        <code className="font-mono text-xs font-semibold text-slate-800">
                          {item.slug}
                        </code>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                          {IMPORTANCE_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={submitting || isDeleting || item.importance === opt.value}
                              onClick={() => void saveSlug(item.slug, opt.value)}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                                item.importance === opt.value
                                  ? `${opt.badgeClass} border shadow-2xs`
                                  : "text-slate-500 hover:text-slate-800"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          disabled={isDeleting || submitting}
                          aria-label={`Remover slug ${item.slug}`}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          >
                            <polyline points="3 6 5 6 21 6" strokeLinecap="round" strokeLinejoin="round" />
                            <path
                              d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <p className="text-[11px] text-slate-500">
            {hasChanges
              ? "Reanalise para aplicar os novos slugs aos e-mails já carregados."
              : "Os slugs são enviados ao Gemini em cada classificação."}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
            >
              Fechar
            </button>
            {(hasChanges || slugs.length > 0) && (
              <button
                type="button"
                onClick={handleReclassifyClick}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
              >
                Reanalisar com Gemini
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
