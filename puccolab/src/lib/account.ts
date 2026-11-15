/**
 * Situação da conta (punições da moderação, migração 0031).
 * Suspensão: com prazo; só pode votar. Banimento: sem prazo; só pode ver e baixar.
 * O banco barra tudo pelo RLS; estas regras servem para a tela avisar antes de tentar.
 */

export type SanctionKind = "suspension" | "ban";

/** Apelo desta punição (0034), como a própria pessoa vê. */
export type AccountAppeal = {
  id: string;
  status: "pending" | "accepted" | "denied";
  reply: string | null;
  created_at: string;
  decided_at: string | null;
};

export type AccountStatus = {
  id: string;
  kind: SanctionKind;
  reasons: string[];
  note: string;
  starts_at: string;
  ends_at: string | null;
  target_title: string | null;
  /** Antes da 0034 o banco não manda este campo. */
  appeal?: AccountAppeal | null;
};

/** Banimento com o apelo negado: a conta fica banida de vez. */
export function isPermanentBan(status: AccountStatus | null) {
  return status?.kind === "ban" && status.appeal?.status === "denied";
}

/** O que a pessoa tenta fazer. */
export type AccountAction = "publish" | "comment" | "report" | "vote";

/** A punição ainda vale? (a suspensão acaba sozinha no prazo). */
export function isActive(status: AccountStatus | null, now = Date.now()): status is AccountStatus {
  if (!status) return false;
  if (status.kind === "ban") return true;
  return !!status.ends_at && new Date(status.ends_at).getTime() > now;
}

/** Mensagem de bloqueio, ou null se a ação é permitida. */
export function blockedMessage(status: AccountStatus | null, action: AccountAction, now = Date.now()): string | null {
  if (!isActive(status, now)) return null;
  if (status.kind === "suspension") {
    if (action === "vote") return null;
    return `Sua conta está suspensa até ${formatDateTime(status.ends_at!)}. Até lá você só pode votar.`;
  }
  return "Sua conta foi banida. Você ainda pode ver e baixar materiais, mas não pode publicar, comentar, votar nem denunciar.";
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Tempo que falta, em partes, para o temporizador: "2d 03h 15min 09s". */
export function remaining(endsAt: string, now = Date.now()) {
  const ms = Math.max(0, new Date(endsAt).getTime() - now);
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60, done: ms === 0 };
}

export function formatRemaining(endsAt: string, now = Date.now()) {
  const r = remaining(endsAt, now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const clock = `${pad(r.hours)}h ${pad(r.minutes)}min ${pad(r.seconds)}s`;
  return r.days > 0 ? `${r.days}d ${clock}` : clock;
}

/** Selo do denunciante pela taxa de acerto (confirmadas ÷ decididas). */
export type ReporterBadge = "trusted" | "neutral" | "unreliable" | "new";

export const REPORTER_BADGE_LABEL: Record<ReporterBadge, string> = {
  trusted: "Confiável",
  neutral: "Neutro",
  unreliable: "Muitas improcedentes",
  new: "Poucas denúncias decididas",
};

/** Precisa de pelo menos 3 denúncias decididas para ganhar selo; 70%+ confiável, 30%- muitas improcedentes. */
export function reporterBadge(confirmed: number, dismissed: number): ReporterBadge {
  const decided = confirmed + dismissed;
  if (decided < 3) return "new";
  const rate = confirmed / decided;
  if (rate >= 0.7) return "trusted";
  if (rate <= 0.3) return "unreliable";
  return "neutral";
}

/** Fim de uma suspensão de `days` dias a partir de agora (ISO). */
export function suspensionEnd(days: number, from = Date.now()) {
  return new Date(from + days * 86_400_000).toISOString();
}

/** Prazos prontos da suspensão, em dias. */
export const SUSPENSION_PRESETS = [1, 3, 7, 30] as const;
