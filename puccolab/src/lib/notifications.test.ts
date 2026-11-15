import { describe, expect, it } from "vitest";
import { notificationCategory, notificationHref, notificationText, type AppNotification } from "@/lib/notifications";

const base: AppNotification = {
  id: "n1",
  type: "comment",
  read: false,
  date: "2026-11-12T12:00:00Z",
  itemId: "p1",
  commentId: null,
  itemKind: "post",
  itemTitle: "Dúvida sobre recursão",
  itemSubject: null,
  actorName: "Ana",
  commentBody: null,
  title: null,
  body: null,
  count: 1,
  reportReason: null,
  isTest: false,
  event: null,
  eventDate: null,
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

describe("notificações de denúncia (para admins)", () => {
  it("publicação denunciada: total e último motivo", () => {
    const n = { ...base, type: "report" as const, count: 2, reportReason: "spam" };
    expect(notificationText(n)).toEqual({
      text: "A publicação “Dúvida sobre recursão” foi denunciada (2 denúncias)",
      detail: "Último motivo: Spam ou propaganda",
    });
    expect(notificationHref(n)).toBe("/admin?aba=denuncias&alvo=p1");
  });

  it("comentário denunciado: singular, motivo e trecho do comentário", () => {
    const n = { ...base, type: "comment_report" as const, count: 1, reportReason: "assedio", commentBody: "texto ofensivo" };
    expect(notificationText(n)).toEqual({
      text: "Um comentário em “Dúvida sobre recursão” foi denunciado (1 denúncia)",
      detail: "Último motivo: Assédio ou bullying · texto ofensivo",
    });
  });
});

describe("cores das notificações (admin)", () => {
  it("normais, de admin (vermelhas) e de teste (amarelas)", () => {
    expect(notificationCategory({ type: "comment", isTest: false })).toBe("normal");
    expect(notificationCategory({ type: "moderation", isTest: false })).toBe("normal");
    expect(notificationCategory({ type: "report", isTest: false })).toBe("admin");
    expect(notificationCategory({ type: "comment_report", isTest: false })).toBe("admin");
    expect(notificationCategory({ type: "blocked", isTest: false })).toBe("admin");
    // teste vence: denúncia num post de teste é amarela
    expect(notificationCategory({ type: "report", isTest: true })).toBe("test");
    expect(notificationCategory({ type: "platform", isTest: true })).toBe("test");
  });

  it("material bloqueado: título guardado na notificação e leva ao painel", () => {
    const n = { ...base, type: "blocked" as const, itemTitle: null, title: "Lista 3", body: "11 antivírus identificaram o arquivo como malicioso." };
    expect(notificationText(n)).toEqual({
      text: "O material “Lista 3” foi bloqueado pelo antivírus",
      detail: "11 antivírus identificaram o arquivo como malicioso.",
    });
    expect(notificationHref(n)).toBe("/admin?aba=conteudo&item=p1");
  });

  it("aviso da moderação ao autor", () => {
    const n = { ...base, type: "moderation" as const, title: "Sua publicação foi suspensa pela moderação", body: "“X” — Motivo: spam" };
    expect(notificationText(n)).toEqual({ text: "Sua publicação foi suspensa pela moderação", detail: "“X” — Motivo: spam" });
  });
});

describe("notificações de evento", () => {
  const event = { id: "e1", title: "P2", kind: "prova" as const, startsAt: "2026-11-19T17:00:00Z", subjectName: "Estrutura de Dados" };
  it("aviso do professor: quem marcou, o tipo e o título; a disciplina embaixo", () => {
    const { text, detail } = notificationText({ ...base, type: "event", actorName: "Prof. Layton", event });
    expect(text).toBe("Prof. Layton marcou prova “P2”");
    expect(detail?.startsWith("Estrutura de Dados · ")).toBe(true);
  });
  it("lembrete: hoje, amanhã ou dias que faltam", () => {
    const at = (count: number) => notificationText({ ...base, type: "event_reminder", count, event, eventDate: "2026-11-19" }).text;
    expect(at(0)).toBe("É hoje: prova “P2”");
    expect(at(1)).toBe("É amanhã: prova “P2”");
    expect(at(7)).toBe("Faltam 7 dias: prova “P2”");
  });
});

describe("tipo desconhecido", () => {
  it("mostra o título e o texto que vierem, sem quebrar", () => {
    const n = { ...base, type: "moderation" as never, title: "Seu post foi revisado", body: "Motivo: spam" };
    expect(notificationText(n)).toEqual({ text: "Seu post foi revisado", detail: "Motivo: spam" });
  });
});

describe("destino das notificações (vai para o que ela menciona)", () => {
  it("comentário e upvote em comentário rolam até o comentário", () => {
    expect(notificationHref({ ...base, type: "comment", commentId: "c9" })).toBe("/post/p1#comentario-c9");
    expect(notificationHref({ ...base, type: "comment_upvote", commentId: "c9" })).toBe("/post/p1#comentario-c9");
  });
  it("upvote no post abre o post", () => {
    expect(notificationHref({ ...base, type: "upvote" })).toBe("/post/p1");
  });
  it("denúncia de comentário abre o caso no painel", () => {
    expect(notificationHref({ ...base, type: "comment_report", commentId: "c9" })).toBe("/admin?aba=denuncias&alvo=c9");
  });
  it("aviso da moderação abre o post (ou o comentário removido)", () => {
    expect(notificationHref({ ...base, type: "moderation", title: "x" })).toBe("/post/p1");
    expect(notificationHref({ ...base, type: "moderation", title: "x", commentId: "c9" })).toBe("/post/p1#comentario-c9");
  });
});

describe("nova publicação numa disciplina seguida", () => {
  it("diz quem publicou, o tipo e a disciplina; o título embaixo", () => {
    const n = { ...base, type: "new_post" as const, itemKind: "material" as const, itemTitle: "Resumo de árvores", itemSubject: "Estrutura de Dados", actorName: "Bia" };
    expect(notificationText(n)).toEqual({ text: "Bia publicou um material em Estrutura de Dados", detail: "“Resumo de árvores”" });
    expect(notificationHref(n)).toBe("/material/p1");
  });
});

describe("apelos (0034)", () => {
  const mod = { ...base, type: "moderation" as const, actorName: null };
  it("admin: 'Novo apelo' abre a aba Apelos no conteúdo citado (ou na lista)", () => {
    expect(notificationHref({ ...mod, title: "Novo apelo" })).toBe("/admin?aba=apelos&alvo=p1");
    expect(notificationHref({ ...mod, title: "Novo apelo", commentId: "c1" })).toBe("/admin?aba=apelos&alvo=c1");
    expect(notificationHref({ ...mod, title: "Novo apelo", itemId: null, itemKind: null })).toBe("/admin?aba=apelos");
  });
  it("resposta do apelo: da conta leva a /conta; de um conteúdo, ao conteúdo", () => {
    expect(notificationHref({ ...mod, title: "Seu apelo foi negado", itemId: null, itemKind: null })).toBe("/conta");
    expect(notificationHref({ ...mod, title: "Seu apelo foi aceito" })).toBe("/post/p1");
  });
});

describe("categoria do apelo novo", () => {
  it("'Novo apelo' é aviso de admin (vermelho, etiqueta Admin); a resposta ao autor é normal", () => {
    expect(notificationCategory({ ...base, type: "moderation", title: "Novo apelo" })).toBe("admin");
    expect(notificationCategory({ ...base, type: "moderation", title: "Seu apelo foi aceito" })).toBe("normal");
  });
});
