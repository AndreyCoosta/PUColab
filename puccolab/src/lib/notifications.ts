import type { Item } from "@/lib/types";

/** Tipos de notificação (mesmos valores da coluna notifications.type, migrações 0010 e 0011). */
export type NotificationType = "platform" | "comment" | "upvote" | "comment_upvote";

export type AppNotification = {
  id: string;
  type: NotificationType;
  read: boolean;
  /** Última atualização: um novo upvote traz a notificação de volta para o topo. */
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
  /** Upvotes do post ou do comentário (tipos "upvote" e "comment_upvote"). */
  count: number;
};

/**
 * Preferências de notificação (tabela notification_settings). `enabled` desliga tudo; os
 * outros campos desligam tipo por tipo. Ainda não há tela para mudar: ela vem com o perfil.
 */
export type NotificationSettings = {
  enabled: boolean;
  platform: boolean;
  comments: boolean;
  upvotes: boolean;
};

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  platform: true,
  comments: true,
  upvotes: true,
};

const quote = (title: string | null) => `“${title ?? "seu post"}”`;

function snippet(text: string, max = 110) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1) + "…" : flat;
}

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
  }
}

const upvotes = (count: number) => `${count} ${count === 1 ? "upvote" : "upvotes"}`;

/** Para onde a notificação leva ao clicar (mensagem da plataforma não leva a lugar nenhum). */
export function notificationHref(n: AppNotification): string | null {
  if (!n.itemId || !n.itemKind) return null;
  return `/${n.itemKind}/${n.itemId}`;
}
