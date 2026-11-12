import type { Item } from "@/lib/types";
import { reasonLabel } from "@/lib/reports";

/** Tipos de notificação (mesmos valores da coluna notifications.type, migrações 0010, 0011 e 0013). */
export type NotificationType = "platform" | "comment" | "upvote" | "comment_upvote" | "report" | "comment_report";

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
  }
}

/** Para onde a notificação leva ao clicar (mensagem da plataforma não leva a lugar nenhum). */
export function notificationHref(n: AppNotification): string | null {
  if (!n.itemId || !n.itemKind) return null;
  return `/${n.itemKind}/${n.itemId}`;
}
