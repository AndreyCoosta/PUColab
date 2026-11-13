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
      <tr><td colspan="3">3° PERÍODO</td></tr>
      <tr><td>FIS4002</td><td>Física II</td><td>4</td></tr>
      <tr><td colspan="3">9º PERÍODO ao 10º PERÍODO</td></tr>
      <tr><td>ENG4800</td><td>Projeto</td><td>2</td></tr>
      <tr><td colspan="3">PERÍODO LETIVO INDETERMINADO</td></tr>
      <tr><td>ACP0900</td><td>Atividades Complementares</td><td>10</td></tr>
    </table><table><tr><td>sem disciplinas</td></tr></table>`;
    expect(parsePage(html)).toEqual([
      [
        { code: "INF1025", name: "Introdução à Programação", period: 1, credits: 4 },
        { code: "ELO0900", name: "Eletivas de Orientação", period: 1, credits: 4 },
        { code: "MAT4161", name: "Cálculo a Uma Variável", period: 2, credits: 4 },
        { code: "FIS4002", name: "Física II", period: 3, credits: 4 },
        { code: "ENG4800", name: "Projeto", period: 9, credits: 2 },
        { code: "ACP0900", name: "Atividades Complementares", period: null, credits: 10 },
      ],
    ]);
  });
});

import { buildCourse, groupName, parseEmenta, pickAlternative } from "./gerar-fluxogramas.mjs";

describe("groupName", () => {
  it("tira o texto do link e respeita o limite", () => {
    expect(groupName("Grupo de Optativas de Filosofia (Clique no código da disciplina e veja lista completa de optativas)")).toBe("Grupo de Optativas de Filosofia");
    expect(groupName("x".repeat(130))).toHaveLength(120);
  });
});

const ementa = (pre, co = "Nenhum co-requisito encontrado") =>
  `<h2>INF1721 | ANALISE DE ALGORITMOS</h2><p>4 créditos</p><h3>Pré-requisitos</h3>${pre}<h3>Co-requisitos</h3>${co}<p>Última atualização da ementa: 01/01/2024</p>`;

describe("parseEmenta", () => {
  it("lê créditos, alternativas com 'e'/'ou', créditos exigidos e ignora nivelamento", () => {
    const e = parseEmenta(
      ementa(
        "<a>INF1010</a> e <a>INF1631</a> ou <a>INF1037</a> e PORTUGUÊS (nivel 3) ou 118 créditos ou MATEMÁTICA (nivel 2)",
        "<a>INF1403</a>",
      ),
    );
    expect(e.credits).toBe(4);
    expect(e.pre).toEqual([
      { codes: ["INF1010", "INF1631"], credits: null },
      { codes: ["INF1037"], credits: null },
      { codes: [], credits: 118 },
    ]);
    expect(e.co).toEqual([{ codes: ["INF1403"], credits: null }]);
  });
  it("sem requisitos", () => {
    expect(parseEmenta(ementa("Nenhum pré-requisito encontrado")).pre).toEqual([]);
  });
});

describe("pickAlternative", () => {
  const period = { INF1037: 2, INF1010: 3, INF1631: 5 };
  const inCur = (c) => c in period;
  const at = (c) => period[c];
  it("só vale alternativa com disciplinas do currículo; empate vai para a de períodos mais cedo", () => {
    const alts = [
      { codes: ["INF1006", "INF1631"], credits: null }, // INF1006 não é do currículo
      { codes: ["INF1010", "INF1631"], credits: null },
      { codes: ["INF1037", "INF1631"], credits: null },
    ];
    expect(pickAlternative(alts, inCur, "INF1721", at)?.codes).toEqual(["INF1037", "INF1631"]);
  });
  it("prefere disciplina a só créditos, mas usa créditos quando é o que sobra", () => {
    expect(pickAlternative([{ codes: [], credits: 100 }, { codes: ["INF1010"], credits: null }], inCur, "X", at)?.codes).toEqual(["INF1010"]);
    expect(pickAlternative([{ codes: ["INF9999"], credits: null }, { codes: [], credits: 118 }], inCur, "X", at)?.credits).toBe(118);
  });
});

describe("buildCourse", () => {
  const rows = [
    { code: "INF1037", name: "Programação em C", period: 2, credits: 4, kind: "disciplina" },
    { code: "INF1010", name: "Estruturas de Dados", period: 3, credits: 4, kind: "disciplina" },
    { code: "INF1920", name: "Estágio", period: 6, credits: 1, kind: "disciplina" },
    { code: "ELO0900", name: "ELETIVAS DE ORIENTAÇÃO", period: 7, credits: 4, kind: "grupo" },
    { code: "ELO0900", name: "Eletivas de Orientação", period: 7, credits: 4, kind: "grupo" },
  ];
  const ementas = new Map([
    ["INF1010", { credits: 4, pre: [{ codes: ["INF1037"], credits: null }], co: [] }],
    // Exige uma disciplina de período posterior: contradiz a periodização e é descartado.
    ["INF1037", { credits: 4, pre: [{ codes: ["INF1010"], credits: null }], co: [] }],
    ["INF1920", { credits: 1, pre: [{ codes: [], credits: 118 }], co: [] }],
  ]);
  const { subjects, groups, edges, dropped } = buildCourse(rows, ementas);
  it("monta setas, créditos exigidos e blocos (somando o mesmo bloco no período)", () => {
    expect(edges).toEqual([{ subject: "INF1010", requires: "INF1037", kind: "pre" }]);
    expect(subjects.get("INF1920")?.minCredits).toBe(118);
    expect(groups).toEqual([{ code: "ELO0900", name: "Eletivas de Orientação", period: 7, credits: 8 }]);
  });
  it("descarta requisito que contradiz a periodização", () => {
    expect(dropped).toHaveLength(1);
    expect(dropped[0]).toContain("INF1037");
  });
});
