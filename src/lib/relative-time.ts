/**
 * Formata um timestamp ISO de sincronização em texto relativo em português
 * (ex.: "Atualizado agora", "Atualizado há 3 min", "Atualizado há 2 h").
 */
export function formatRelativeSyncTime(
  iso: string | null | undefined,
  nowMs: number = Date.now(),
): string {
  if (!iso) return "Ainda não sincronizado";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "Ainda não sincronizado";

  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 45) return "Atualizado agora";

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `Atualizado há ${diffMin} min`;
  }

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return `Atualizado há ${diffHours} h`;
  }

  const diffDays = Math.floor(diffHours / 24);
  return diffDays === 1 ? "Atualizado há 1 dia" : `Atualizado há ${diffDays} dias`;
}

export function formatNewEmailsBanner(count: number): string {
  if (count <= 0) return "";
  return count === 1 ? "1 novo e-mail" : `${count} novos e-mails`;
}
