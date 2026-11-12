import { describe, expect, it } from "vitest";
import { notificationHref, notificationText, type AppNotification } from "@/lib/notifications";

const base: AppNotification = {
  id: "n1",
  type: "comment",
  read: false,
  date: "2026-11-12T12:00:00Z",
  itemId: "p1",
  itemKind: "post",
  itemTitle: "Dúvida sobre recursão",
  actorName: "Ana",
  commentBody: null,
  title: null,
  body: null,
  count: 1,
};

describe("texto das notificações", () => {
  it("comentário: quem comentou, em qual post, e um trecho do comentário", () => {
    const { text, detail } = notificationText({ ...base, commentBody: "  Tenta\n desenhar a pilha de chamadas. " });
    expect(text).toBe("Ana comentou no seu post “Dúvida sobre recursão”");
    expect(detail).toBe("Tenta desenhar a pilha de chamadas.");
  });

  it("comentário longo vira trecho com reticências", () => {
    const { detail } = notificationText({ ...base, commentBody: "a".repeat(300) });
    expect(detail).toHaveLength(110);
    expect(detail!.endsWith("…")).toBe(true);
  });

  it("upvote: uma notificação com o total, no singular ou plural", () => {
    expect(notificationText({ ...base, type: "upvote", count: 1 }).text).toBe("Seu post “Dúvida sobre recursão” teve 1 upvote");
    expect(notificationText({ ...base, type: "upvote", count: 7 }).text).toBe("Seu post “Dúvida sobre recursão” teve 7 upvotes");
  });

  it("upvote em comentário: total e trecho do comentário", () => {
    const n = { ...base, type: "comment_upvote" as const, count: 3, commentBody: "Desenha a pilha." };
    expect(notificationText(n)).toEqual({ text: "Seu comentário em “Dúvida sobre recursão” teve 3 upvotes", detail: "Desenha a pilha." });
    expect(notificationHref(n)).toBe("/post/p1");
  });

  it("mensagem da plataforma: título e corpo", () => {
    const n = { ...base, type: "platform" as const, itemId: null, itemKind: null, title: "Manutenção", body: "Sábado às 22h." };
    expect(notificationText(n)).toEqual({ text: "Manutenção", detail: "Sábado às 22h." });
  });
});

describe("destino ao clicar", () => {
  it("leva ao post ou material; mensagem da plataforma não leva a lugar nenhum", () => {
    expect(notificationHref(base)).toBe("/post/p1");
    expect(notificationHref({ ...base, itemKind: "material", itemId: "m1" })).toBe("/material/m1");
    expect(notificationHref({ ...base, type: "platform", itemId: null, itemKind: null })).toBeNull();
  });
});
