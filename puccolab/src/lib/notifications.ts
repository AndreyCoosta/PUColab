import type { CalendarKind, Item } from "@/lib/types";
import { kindInfo } from "@/lib/calendar";
import { reasonLabel } from "@/lib/reports";

/** Tipos de notificação (mesmos valores da coluna notifications.type, migrações 0010, 0011, 0013, 0017, 0028 e a de admin). */
export type NotificationType =
  | "platform"
  | "comment"
  | "upvote"
  | "comment_upvote"
  | "report"
  | "comment_report"
  | "blocked"
  | "moderation"
  | "event"
  | "event_reminder"
  | "new_post";

/**
 * Categoria (cor) da notificação:
 * - normal: as da conta (comentários, upvotes, mensagens da plataforma, avisos da moderação);
 * - admin (vermelha): denúncias e material bloqueado pelo antivírus — só admins recebem;
 * - test (amarela): geradas por testes de admin (publicações de teste, envio de teste).
 */
export type NotificationCategory = "normal" | "admin" | "test";

export type AppNotification = {
  id: string;
  type: NotificationType;
  read: boolean;
  /** Última atualização: um novo upvote (ou denúncia) traz a notificação de volta para o topo. */
  date: string;
  itemId: string | null;
  /** Comentário citado (comentário novo, upvote em comentário, denúncia de comentário). */
  commentId: string | null;
  itemKind: Item["kind"] | null;
  itemTitle: string | null;
  /** Disciplina da publicação (aviso de nova postagem). */
  itemSubject: string | null;
  /** Quem comentou, ou quem deu o último upvote. */
  actorName: string | null;
  commentBody: string | null;
  /** Mensagem da plataforma. */
  title: string | null;
  body: string | null;
  /** Upvotes ou denúncias do post/comentário. */
  count: number;
  /** Motivo da última denúncia (tipos "report" e "comment_report", só para admins). */
  reportReason: string | null;
  /** Gerada por teste de admin (amarela). */
  isTest: boolean;
  /** Evento do calendário (tipos "event" e "event_reminder"). */
  event: { id: string; title: string | null; kind: CalendarKind; startsAt: string; subjectName: string | null } | null;
  /** Dia da ocorrência lembrada ("aaaa-mm-dd"), no lembrete. */
  eventDate: string | null;
};

/**
 * Preferências de notificação (tabela notification_settings). `enabled` desliga tudo; os
 * outros campos desligam tipo por tipo (`reports` só faz diferença para admins).
 * Ainda não há tela para mudar: ela vem com o perfil.
 */
export type NotificationSettings = {
  enabled: boolean;
  platform: boolean;
  comments: boolean;
  upvotes: boolean;
  reports: boolean;
  /** Eventos do calendário: aviso do professor e lembretes de prova e entrega. */
  events: boolean;
  /** Novas postagens nas disciplinas em que a pessoa está inscrita. */
  subjects: boolean;
};

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  platform: true,
  comments: true,
  upvotes: true,
  reports: true,
  events: true,
  subjects: true,
};

const quote = (title: string | null, fallback = "seu post") => `“${title ?? fallback}”`;

function snippet(text: string, max = 110) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1) + "…" : flat;
}

const upvotes = (count: number) => `${count} ${count === 1 ? "upvote" : "upvotes"}`;
const reports = (count: number) => `${count} ${count === 1 ? "denúncia" : "denúncias"}`;

/** Texto da notificação: a frase principal e, quando houver, um detalhe abaixo. */
export function notificationText(n: AppNotification): { text: string; detail: string | null } {
  switch (n.type) {
    case "platform":
      return { text: n.title ?? "Mensagem da plataforma", detail: n.body };
    case "comment":
      return {
        text: `${n.actorName ?? "Alguém"} comentou no seu post ${quote(n.itemTitle)}`,
        detail: n.commentBody ? snippet(n.commentBody) : null,
      };
    case "upvote":
      return { text: `Seu post ${quote(n.itemTitle)} teve ${upvotes(n.count)}`, detail: null };
    case "comment_upvote":
      return {
        text: `Seu comentário em ${quote(n.itemTitle)} teve ${upvotes(n.count)}`,
        detail: n.commentBody ? snippet(n.commentBody) : null,
      };
    case "report":
      return {
        text: `A publicação ${quote(n.itemTitle, "sem título")} foi denunciada (${reports(n.count)})`,
        detail: n.reportReason ? `Último motivo: ${reasonLabel(n.reportReason)}` : null,
      };
    case "comment_report":
      return {
        text: `Um comentário em ${quote(n.itemTitle, "uma publicação")} foi denunciado (${reports(n.count)})`,
        detail: [n.reportReason && `Último motivo: ${reasonLabel(n.reportReason)}`, n.commentBody && snippet(n.commentBody, 80)]
          .filter(Boolean)
          .join(" · ") || null,
      };
    case "blocked":
      return {
        text: `O material ${quote(n.title ?? n.itemTitle, "sem título")} foi bloqueado pelo antivírus`,
        detail: n.body,
      };
    case "moderation":
      return { text: n.title ?? "Aviso da moderação", detail: n.body };
    case "event": {
      const e = n.event;
      const what = e ? `${kindInfo(e.kind).label.toLowerCase()} ${quote(e.title, kindInfo(e.kind).label)}` : "um evento";
      return { text: `${n.actorName ?? "Seu professor"} marcou ${what}`, detail: e ? eventDetail(e.subjectName, e.startsAt) : null };
    }
    case "event_reminder": {
      const e = n.event;
      const when = n.count === 0 ? "É hoje" : n.count === 1 ? "É amanhã" : `Faltam ${n.count} dias`;
      const what = e ? `${kindInfo(e.kind).label.toLowerCase()} ${quote(e.title, kindInfo(e.kind).label)}` : "o evento";
      return { text: `${when}: ${what}`, detail: e ? eventDetail(e.subjectName, n.eventDate ?? e.startsAt) : null };
    }
    case "new_post":
      return {
        text: `${n.actorName ?? "Alguém"} publicou ${n.itemKind === "material" ? "um material" : "um fórum"} em ${n.itemSubject ?? "uma disciplina que você segue"}`,
        detail: n.itemTitle ? quote(n.itemTitle) : null,
      };
    default:
      // Tipo que este site ainda não conhece: mostra o título e o texto que vierem.
      return { text: n.title ?? "Nova notificação", detail: n.body };
  }
}

/** "Estrutura de Dados · qui, 19/11" (a data vem do dia do evento ou da ocorrência). */
function eventDetail(subjectName: string | null, date: string) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00`) : new Date(date);
  const day = d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
  return [subjectName, day].filter(Boolean).join(" · ");
}

/** Denúncias e bloqueios são avisos de admin (vermelhos); qualquer coisa de teste é amarela. */
export function notificationCategory(n: Pick<AppNotification, "type" | "isTest"> & Partial<Pick<AppNotification, "title">>): NotificationCategory {
  if (n.isTest) return "test";
  if (n.type === "report" || n.type === "comment_report" || n.type === "blocked") return "admin";
  // Apelo novo (0034) vem com o tipo moderation, mas é aviso de admin.
  if (n.type === "moderation" && n.title === "Novo apelo") return "admin";
  return "normal";
}

/** Aviso da moderação sobre a conta (e não sobre uma publicação). */
export function isAccountNotice(n: Pick<AppNotification, "type" | "title" | "itemId">) {
  if (n.type !== "moderation") return false;
  const title = n.title ?? "";
  // Resposta de um apelo da conta (sem publicação ligada) também leva à situação da conta.
  return /^(Sua conta|Seu banimento|Sua suspensão)/.test(title) || (/^Seu apelo/.test(title) && !n.itemId);
}

/** Aviso de admin: chegou um apelo (0034). */
export function isAppealAlert(n: Pick<AppNotification, "type" | "title">) {
  return n.type === "moderation" && n.title === "Novo apelo";
}

/** Para onde a notificação leva ao clicar (mensagem da plataforma não leva a lugar nenhum). */
export function notificationHref(n: AppNotification): string | null {
  switch (n.type) {
    // Avisos de admin abrem no painel, já no caso / material citado.
    case "report":
      return n.itemId ? `/admin?aba=denuncias&alvo=${n.itemId}` : "/admin?aba=denuncias";
    case "comment_report":
      return n.commentId ? `/admin?aba=denuncias&alvo=${n.commentId}` : "/admin?aba=denuncias";
    case "blocked":
      return n.itemId ? `/admin?aba=conteudo&item=${n.itemId}` : "/admin?aba=conteudo";
  }
  // Aviso sobre a própria conta (suspensão, banimento, retirada): abre a situação da conta.
  if (isAppealAlert(n)) return n.commentId ? `/admin?aba=apelos&alvo=${n.commentId}` : n.itemId ? `/admin?aba=apelos&alvo=${n.itemId}` : "/admin?aba=apelos";
  if (isAccountNotice(n)) return "/conta";
  if (!n.itemId || !n.itemKind) return null;
  const post = `/${n.itemKind}/${n.itemId}`;
  // Comentário: rola até ele na página do post.
  const onComment = n.commentId && (n.type === "comment" || n.type === "comment_upvote" || n.type === "moderation");
  return onComment ? `${post}#comentario-${n.commentId}` : post;
}
