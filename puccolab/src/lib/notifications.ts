import type { Item } from "@/lib/types";
import { reasonLabel } from "@/lib/reports";

/** Tipos de notificação (mesmos valores da coluna notifications.type, migrações 0010, 0011, 0013 e 0017). */
export type NotificationType =
  | "platform"
  | "comment"
  | "upvote"
  | "comment_upvote"
  | "report"
  | "comment_report"
  | "blocked"
  | "moderation";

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
  itemKind: Item["kind"] | null;
  itemTitle: string | null;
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
};

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  platform: true,
  comments: true,
  upvotes: true,
  reports: true,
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
  }
}

/** Denúncias e bloqueios são avisos de admin (vermelhos); qualquer coisa de teste é amarela. */
export function notificationCategory(n: Pick<AppNotification, "type" | "isTest">): NotificationCategory {
  if (n.isTest) return "test";
  if (n.type === "report" || n.type === "comment_report" || n.type === "blocked") return "admin";
  return "normal";
}

/** Para onde a notificação leva ao clicar (mensagem da plataforma não leva a lugar nenhum). */
export function notificationHref(n: AppNotification): string | null {
  // O material bloqueado de outra pessoa não abre no site: o admin cuida dele no painel.
  if (n.type === "blocked") return "/admin?aba=conteudo";
  if (!n.itemId || !n.itemKind) return null;
  return `/${n.itemKind}/${n.itemId}`;
}
