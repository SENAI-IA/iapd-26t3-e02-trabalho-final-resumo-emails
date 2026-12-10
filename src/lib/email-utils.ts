import type { Category, Importance } from "@/lib/rules";
import type { InboxPeriod } from "@/lib/gmail";

// ---------------------------------------------------------------------------
// Opções de período
// ---------------------------------------------------------------------------

export const PERIOD_OPTIONS: { value: InboxPeriod; label: string }[] = [
  { value: "24h", label: "24 horas" },
  { value: "3d", label: "3 dias" },
  { value: "7d", label: "7 dias" },
];

// ---------------------------------------------------------------------------
// Estilos de importância
// ---------------------------------------------------------------------------

export const IMPORTANCE_STYLES: Record<
  Importance,
  { badge: string; dot: string; border: string; label: string }
> = {
  ALTA: {
    badge: "bg-rose-50 text-rose-700 border-rose-200/90",
    dot: "bg-rose-500",
    border: "border-l-rose-500",
    label: "Alta",
  },
  MEDIA: {
    badge: "bg-amber-50 text-amber-800 border-amber-200/90",
    dot: "bg-amber-500",
    border: "border-l-amber-400",
    label: "Média",
  },
  BAIXA: {
    badge: "bg-slate-100 text-slate-600 border-slate-200/90",
    dot: "bg-slate-400",
    border: "border-l-slate-300",
    label: "Baixa",
  },
};

// ---------------------------------------------------------------------------
// Labels de categoria
// ---------------------------------------------------------------------------

export const CATEGORY_LABELS: Record<Category, string> = {
  ACAO: "Ação necessária",
  PRAZO: "Prazo / Evento",
  FINANCEIRO: "Financeiro",
  INFORMATIVO: "Informativo",
  NEWSLETTER: "Newsletter",
  NOTIFICACAO: "Notificação",
};

// ---------------------------------------------------------------------------
// Paleta de avatares
// ---------------------------------------------------------------------------

export const AVATAR_PALETTE = [
  "bg-indigo-100 text-indigo-700",
  "bg-sky-100 text-sky-700",
  "bg-emerald-100 text-emerald-700",
  "bg-violet-100 text-violet-700",
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-700",
];

// ---------------------------------------------------------------------------
// Formatadores
// ---------------------------------------------------------------------------

export function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDeadline(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return dateStr;
}

// ---------------------------------------------------------------------------
// Parser de remetente
// ---------------------------------------------------------------------------

export type ParsedSender = {
  name: string;
  email: string;
  initials: string;
  tone: string;
};

export function parseSender(raw: string): ParsedSender {
  const angleMatch = /^(.*?)\s*<([^>]+)>$/.exec(raw.trim());
  const rawName = (angleMatch ? angleMatch[1] : raw).replace(/^["']|["']$/g, "").trim();
  const email = (angleMatch ? angleMatch[2] : raw).trim();
  const displayName = rawName || email.split("@")[0] || "Remetente";

  const words = displayName.split(/[\s._-]+/).filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : displayName.slice(0, 2).toUpperCase();

  let hash = 0;
  for (let i = 0; i < displayName.length; i++) {
    hash = (hash * 31 + displayName.charCodeAt(i)) | 0;
  }
  const tone = AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];

  return {
    name: displayName,
    email: email !== displayName ? email : "",
    initials,
    tone,
  };
}

// ---------------------------------------------------------------------------
// Helpers numéricos
// ---------------------------------------------------------------------------

export function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}
