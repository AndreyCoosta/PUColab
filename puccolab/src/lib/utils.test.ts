import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exactSubject, filterAndSort, formatPoints, groupByDept, matchSubjects, rankComments, safeNext, slug, tagColor, timeAgo } from "@/lib/utils";
import type { Comment, Item } from "@/lib/types";

const NOW = new Date("2026-10-29T12:00:00Z");

function post(id: string, over: Partial<Item> = {}): Item {
  return {
    id,
    kind: "post",
    authorId: "u1",
    subjectCode: "INF1010",
    subjectName: "Estrutura de Dados",
    title: `Post ${id}`,
    author: "Ana",
    authorIsProfessor: false,
    authorPoints: 0,
    date: NOW.toISOString(),
    score: 0,
    comments: [],
    tag: "Dúvida",
    body: "",
    ...over,
  } as Item;
}

function material(id: string, over: Partial<Item> = {}): Item {
  return {
    ...post(id),
    kind: "material",
    docType: "Resumo",
    description: "",
    pages: null,
    downloads: 0,
    filePath: null,
    fileName: null,
    ...over,
  } as Item;
}

describe("busca de disciplinas", () => {
  const subjects = [
    { code: "INF1010", name: "Estrutura de Dados", dept: "Informática" },
    { code: "INF1005", name: "Fundamentos de Programação", dept: "Informática" },
    { code: "MAT1153", name: "Cálculo a Uma Variável", dept: "Matemática" },
    { code: "FIS1053", name: "Física 1", dept: "Física" },
  ];
  const codes = (q: string) => matchSubjects(subjects, q).map((s) => s.code);

  it("encontra pelo começo do código, sem diferenciar maiúsculas", () => {
    expect(codes("inf")).toEqual(["INF1005", "INF1010"]);
    expect(codes("INF10")).toEqual(["INF1005", "INF1010"]);
    expect(codes("inf 1010")).toEqual(["INF1010"]);
  });

  it("encontra pelo nome, sem acentos", () => {
    expect(codes("calculo")).toEqual(["MAT1153"]);
    expect(codes("dados")).toEqual(["INF1010"]);
  });

  it("põe o código exato primeiro e respeita o limite", () => {
    expect(codes("1053")).toEqual(["FIS1053"]);
    expect(matchSubjects(subjects, "i", 2)).toHaveLength(2);
    expect(codes("   ")).toEqual([]);
  });

  it("reconhece o código digitado por inteiro", () => {
    expect(exactSubject(subjects, "mat1153")?.code).toBe("MAT1153");
    expect(exactSubject(subjects, "MAT 1153")?.code).toBe("MAT1153");
    expect(exactSubject(subjects, "mat115")).toBeUndefined();
  });
});

describe("safeNext", () => {
  it("aceita caminhos do próprio site", () => {
    expect(safeNext("/publicar")).toBe("/publicar");
    expect(safeNext("/post/abc?x=1#c")).toBe("/post/abc?x=1#c");
  });

  it("bloqueia redirecionamento para outro site", () => {
    for (const evil of ["//evil.com", "/\\evil.com", "/\\/evil.com", "https://evil.com", "evil.com", "/%5C%5Cevil.com/x"]) {
      expect(new URL(safeNext(evil), "https://puccolab.app").origin).toBe("https://puccolab.app");
    }
  });

  it("cai na página inicial sem destino", () => {
    expect(safeNext(null)).toBe("/");
    expect(safeNext(undefined)).toBe("/");
    expect(safeNext("")).toBe("/");
  });
});

describe("slug", () => {
  it("remove acentos e troca espaços por hífen", () => {
    expect(slug("Lista de Exercícios")).toBe("lista-de-exercicios");
    expect(slug("Dúvida")).toBe("duvida");
  });
});

describe("tagColor", () => {
  it("dá uma cor a cada tipo e um padrão neutro para os desconhecidos", () => {
    expect(tagColor("Aviso")).toContain("red");
    expect(tagColor("Prova Antiga")).toContain("red");
    expect(tagColor("Lista de Exercícios")).toContain("green");
    expect(tagColor("Dúvida")).toContain("gold");
    expect(tagColor("Qualquer coisa")).toBe("bg-paper text-stone");
  });
});

describe("timeAgo", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("formata intervalos em português", () => {
    expect(timeAgo(NOW.toISOString())).toBe("agora mesmo");
    expect(timeAgo("2026-10-29T11:59:00Z")).toBe("há 1 minuto");
    expect(timeAgo("2026-10-29T09:00:00Z")).toBe("há 3 horas");
    expect(timeAgo("2026-10-27T12:00:00Z")).toBe("há 2 dias");
    expect(timeAgo("2026-07-29T12:00:00Z")).toBe("há 3 meses");
  });

  it("não mostra tempo negativo para datas no futuro", () => {
    expect(timeAgo("2026-10-30T12:00:00Z")).toBe("agora mesmo");
  });
});

describe("groupByDept", () => {
  it("segue DEPT_ORDER e põe departamentos novos no fim", () => {
    const { order } = groupByDept([
      { code: "ABC1234", name: "Nova", dept: "Outras" },
      { code: "MAT1153", name: "Cálculo", dept: "Matemática" },
      { code: "INF1010", name: "ED", dept: "Informática" },
    ]);
    expect(order).toEqual(["Informática", "Matemática", "Outras"]);
  });
});

describe("filterAndSort", () => {
  const base = { query: "", filter: "all" as const, sort: "top" as const, savedIds: [] };
  const list = [
    material("m1", { score: 5, title: "Resumo de pilhas" }),
    post("p1", { score: 10, subjectCode: "MAT1153", subjectName: "Cálculo" }),
    post("p2", { score: 1, date: "2026-10-01T00:00:00Z" }),
  ];

  it("filtra por tipo e por salvos", () => {
    expect(filterAndSort(list, { ...base, filter: "materials" }).map((i) => i.id)).toEqual(["m1"]);
    expect(filterAndSort(list, { ...base, filter: "posts" }).map((i) => i.id)).toEqual(["p1", "p2"]);
    expect(filterAndSort(list, { ...base, filter: "saved", savedIds: ["p2"] }).map((i) => i.id)).toEqual(["p2"]);
  });

  it("busca por título, código e nome da matéria, sem diferenciar maiúsculas", () => {
    expect(filterAndSort(list, { ...base, query: "PILHAS" }).map((i) => i.id)).toEqual(["m1"]);
    expect(filterAndSort(list, { ...base, query: "mat1153" }).map((i) => i.id)).toEqual(["p1"]);
    expect(filterAndSort(list, { ...base, query: "cálculo" }).map((i) => i.id)).toEqual(["p1"]);
  });

  it("ordena por score, por data e não altera a lista original", () => {
    expect(filterAndSort(list, base).map((i) => i.id)).toEqual(["p1", "m1", "p2"]);
    expect(filterAndSort(list, { ...base, sort: "new" }).map((i) => i.id).at(-1)).toBe("p2");
    expect(list.map((i) => i.id)).toEqual(["m1", "p1", "p2"]);
  });
});

describe("rankComments", () => {
  const c = (id: string, score: number, date: string): Comment => ({ id, authorId: "u", author: "Ana", authorIsProfessor: false, authorPoints: 0, body: "", date, score, removed: null });

  it("põe os mais votados primeiro e, no empate, o mais antigo", () => {
    const list = [
      c("novo0", 0, "2026-10-29T12:00:00Z"),
      c("menos1", -1, "2026-10-28T12:00:00Z"),
      c("top3", 3, "2026-10-29T13:00:00Z"),
      c("velho0", 0, "2026-10-27T12:00:00Z"),
    ];
    expect(rankComments(list).map((x) => x.id)).toEqual(["top3", "velho0", "novo0", "menos1"]);
    expect(list[0].id).toBe("novo0"); // não altera a lista original
  });
});

describe("formatPoints", () => {
  it("encurta a partir de mil, sem arredondar para cima", () => {
    expect(formatPoints(0)).toBe("0");
    expect(formatPoints(999)).toBe("999");
    expect(formatPoints(1000)).toBe("1 mil");
    expect(formatPoints(1299)).toBe("1,2 mil");
    expect(formatPoints(15800)).toBe("15 mil");
  });
});
