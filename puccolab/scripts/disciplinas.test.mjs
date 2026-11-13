import { describe, expect, it } from "vitest";
import { bestName, buildMigration, tidyName } from "./importar-disciplinas.mjs";
import { parsePage } from "./baixar-disciplinas-puc.mjs";

const variants = (obj) => new Map(Object.entries(obj));

describe("tidyName", () => {
  it("tira o tudo-maiúsculas e mantém as palavras pequenas em minúsculas", () => {
    expect(tidyName("INTRODUÇÃO À ECONOMIA")).toBe("Introdução à Economia");
    expect(tidyName("GESTÃO DE MARKETING II")).toBe("Gestão de Marketing II");
  });
  it("corrige algarismo romano", () => {
    expect(tidyName("Desenho de Arquitetura Ii")).toBe("Desenho de Arquitetura II");
  });
  it("não mexe em nome já bem escrito", () => {
    expect(tidyName("Cálculo a Várias Variáveis I")).toBe("Cálculo a Várias Variáveis I");
  });
});

describe("bestName", () => {
  it("prefere a grafia mais comum que não é toda em maiúsculas", () => {
    expect(bestName(variants({ "ÉTICA CRISTÃ": 3, "Ética Cristã": 64, "Ética Crista": 1 }))).toBe("Ética Cristã");
  });
  it("prefere o nome por extenso à abreviação, mesmo menos comum", () => {
    expect(bestName(variants({ "Intr Int Humano-Computador": 5, "Introdução à Interação Humano-Computador": 1 }))).toBe(
      "Introdução à Interação Humano-Computador",
    );
  });
  it("no empate, fica com a que tem acento", () => {
    expect(bestName(variants({ "Etica Cristã": 1, "Ética Cristã": 1 }))).toBe("Ética Cristã");
  });
});

describe("buildMigration", () => {
  const rows = [
    { code: "INF1010", name: "Estruturas de Dados", course: "Ciência da Computação", period: "3" },
    { code: "inf 1010", name: "ESTRUTURAS DE DADOS", course: "", period: "" },
    { code: "MAT4161", name: "Cálculo a Uma Variável", course: "Ciência da Computação", period: "2" },
    { code: "MAT4161", name: "Cálculo a Uma Variável", course: "Ciência da Computação", period: "5" },
    { code: "FIL1001", name: "D'Alembert e a Humano- Computador", course: "", period: "" },
    { code: "XX", name: "inválida" },
  ];
  const { text, list, courses, skipped } = buildMigration(rows, "teste.csv");

  it("junta as repetições, normaliza o código e ignora linha inválida", () => {
    expect(list.map((r) => r.code)).toEqual(["FIL1001", "INF1010", "MAT4161"]);
    expect(skipped).toBe(1);
    expect(list.find((r) => r.code === "INF1010")?.dept).toBe("Informática");
  });
  it("escapa aspas e junta hífen quebrado", () => {
    expect(text).toContain("('FIL1001', 'D''Alembert e a Humano-Computador', 'Filosofia')");
  });
  it("não renomeia disciplina já organizada (fora de Outras)", () => {
    expect(text).toContain("set name = case when public.subjects.dept = 'Outras' then excluded.name else public.subjects.name end");
  });
  it("monta o currículo com o primeiro período de cada disciplina", () => {
    expect(courses).toEqual(["Ciência da Computação"]);
    expect(text).toContain("('Ciência da Computação', 'MAT4161', 2)");
    expect(text).not.toContain("'MAT4161', 5)");
    expect(text).toContain("delete from public.course_subjects where course = 'Ciência da Computação' and subject_code not in ('MAT4161', 'INF1010');");
  });
});

describe("parsePage", () => {
  it("lê código, nome e o período da linha de título (com &ordm;)", () => {
    const html = `<table>
      <tr><td>Código</td><td>Nome da Disciplina</td><td>Créditos</td></tr>
      <tr><td colspan="3">1&ordm; PERÍODO</td></tr>
      <tr><td><a href="#">INF1025 </a></td><td> Introdução à   Programação </td><td>4</td></tr>
      <tr><td>ELO0900</td><td>Eletivas de Orientação</td><td>4</td></tr>
      <tr><td colspan="3">2º CICLO</td></tr>
      <tr><td>MAT4161</td><td>Cálculo a Uma Variável</td><td>4</td></tr>
    </table><table><tr><td>sem disciplinas</td></tr></table>`;
    expect(parsePage(html)).toEqual([
      [
        { code: "INF1025", name: "Introdução à Programação", period: 1 },
        { code: "ELO0900", name: "Eletivas de Orientação", period: 1 },
        { code: "MAT4161", name: "Cálculo a Uma Variável", period: 2 },
      ],
    ]);
  });
});
