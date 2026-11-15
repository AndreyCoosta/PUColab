import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyCompleted,
  completedChanges,
  buildCurriculum,
  columnOf,
  columns,
  creditsBefore,
  addExtra,
  defaultPlan,
  dropTargets,
  edges,
  explain,
  isDone,
  MAX_EXTRAS,
  move,
  persistable,
  problems,
  PARKED,
  addPeriod,
  freeze,
  withPin,
  related,
  removeExtra,
  removePeriod,
  sanitizePlan,
  samePlan,
  schedule,
  setCurrent,
  setDone,
  setMaxCredits,
  setUntil,
  summarize,
  unpin,
  withExtras,
  type Curriculum,
  type Extra,
  type GroupRow,
  type PlanState,
  type PrereqRow,
  type Schedule,
  type SubjectRow,
} from "@/lib/plan";

// ---------- O currículo de verdade, lido das migrações ----------
// Assim os testes conferem os dados que vão para o banco, não uma cópia deles.
const COURSE = "Ciência da Computação";
const sql = (file: string) => readFileSync(new URL(`./supabase/migrations/${file}`, import.meta.url), "utf8");
const all = (text: string, re: RegExp) => [...text.matchAll(re)];

function realCurriculum(): Curriculum {
  const names = new Map(all(sql("0005_disciplinas_computacao.sql"), /\('([A-Z]{3}\d{4})', '([^']+)', '[^']+'\)/g).map((m) => [m[1], m[2]]));
  const periods = all(sql("0012_curso_disciplinas.sql"), /\('Ciência da Computação', '([A-Z]{3}\d{4})', (\d+)\)/g);
  const flow = sql("0021_fluxograma.sql");
  const credits = new Map(all(flow, /\('([A-Z]{3}\d{4})', (\d+), (null|\d+)\)/g).map((m) => [m[1], { credits: Number(m[2]), min: m[3] === "null" ? null : Number(m[3]) }]));
  const subjects: SubjectRow[] = periods.map((m) => ({
    subject_code: m[1],
    period: Number(m[2]),
    credits: credits.get(m[1])?.credits ?? null,
    min_credits: credits.get(m[1])?.min ?? null,
    subjects: { name: names.get(m[1]) ?? m[1] },
  }));
  const groups: GroupRow[] = all(flow, /\('Ciência da Computação', '([A-Z]{3}\d{4})', '([^']+)', (null|\d+), (\d+)\)/g).map((m) => ({
    code: m[1],
    name: m[2],
    period: m[3] === "null" ? null : Number(m[3]),
    credits: Number(m[4]),
  }));
  const prereqs: PrereqRow[] = all(flow, /\('Ciência da Computação', '([A-Z]{3}\d{4})', '([A-Z]{3}\d{4})', '(pre|co)'\)/g).map((m) => ({
    subject_code: m[1],
    requires_code: m[2],
    kind: m[3],
  }));
  return buildCurriculum(COURSE, subjects, groups, prereqs);
}

const cur = realCurriculum();
const node = (id: string) => cur.nodes.find((n) => n.id === id)!;
const plan = (over: Partial<PlanState> = {}): PlanState => ({ current: 1, until: 8, maxCredits: 30, done: {}, pins: {}, extras: {}, ...over });

/** As regras que todo plano calculado precisa respeitar. */
function expectValid(c: Curriculum, st: PlanState, s: Schedule) {
  for (const n of c.nodes) {
    if (s.done.has(n.id)) {
      expect(s.at[n.id]).toBeUndefined();
      continue;
    }
    const at = s.at[n.id];
    expect(at, `${n.id} sem período`).toBeGreaterThanOrEqual(Math.max(st.current, st.pins[n.id] ?? n.period));
    for (const p of n.pre) expect(s.done.has(p) || s.at[p] < at, `${n.id} antes de ${p}`).toBe(true);
    for (const co of n.co) expect(s.done.has(co) || s.at[co] <= at, `${n.id} antes do co-requisito ${co}`).toBe(true);
    expect(creditsBefore(c, s, at), `${n.id} sem os créditos exigidos`).toBeGreaterThanOrEqual(n.minCredits);
  }
  if (st.maxCredits != null) {
    for (const period of new Set(Object.values(s.at))) {
      const auto = c.nodes.filter((n) => s.at[n.id] === period && st.pins[n.id] == null && !(period === st.current && n.period === period));
      const credits = auto.reduce((sum, n) => sum + n.credits, 0);
      expect(credits <= st.maxCredits || auto.length === 1, `período ${period} acima da carga máxima`).toBe(true);
    }
  }
}

describe("currículo de Ciência da Computação (migrações)", () => {
  it("tem as 38 disciplinas, os blocos de optativas e os créditos oficiais", () => {
    expect(cur.nodes.filter((n) => !n.group)).toHaveLength(38);
    expect(cur.nodes.filter((n) => n.group)).toHaveLength(14);
    expect(cur.periods).toBe(8);
    expect(cur.loose).toEqual([{ code: "ACP0900", name: "Atividades Complementares", credits: 10 }]);
    const perPeriod = Array.from({ length: 8 }, (_, i) => cur.nodes.filter((n) => n.period === i + 1).reduce((sum, n) => sum + n.credits, 0));
    expect(perPeriod).toEqual([22, 22, 28, 28, 26, 26, 28, 22]); // periodização da PUC-Rio
    expect(perPeriod.reduce((a, b) => a + b, 0) + cur.loose[0].credits).toBe(212); // total do currículo
    expect(cur.nodes.filter((n) => !n.group).reduce((sum, n) => sum + n.credits, 0)).toBe(140); // obrigatórias
    expect(cur.nodes.every((n) => n.credits > 0 && n.name.length > 2)).toBe(true);
  });

  it("liga pré-requisitos, co-requisitos e créditos exigidos", () => {
    expect(node("INF1041").pre.sort()).toEqual(["INF1010", "INF1040", "INF1383"]);
    expect(node("INF1041").co.sort()).toEqual(["INF1027", "INF1636"]);
    expect(node("INF1039").co.sort()).toEqual(["INF1037", "INF1403"]);
    expect(node("CRE1241").pre).toEqual(["CRE0712@3"]); // exige uma optativa de Cristianismo
    expect(node("CRE0712@3").pre).toEqual(["CRE1200"]);
    expect(node("INF1950").minCredits).toBe(120);
    expect(node("INF1920").minCredits).toBe(118);
    expect(node("CRE1275").minCredits).toBe(100);
  });

  it("o plano de quem está no 1º período é a periodização oficial", () => {
    const st = defaultPlan(cur);
    const s = schedule(cur, st);
    expect(st).toEqual(plan());
    for (const n of cur.nodes) expect(s.at[n.id], n.id).toBe(n.period);
    expect(s.load).toEqual({ 1: 22, 2: 22, 3: 28, 4: 28, 5: 26, 6: 26, 7: 28, 8: 22 });
    expect(s.end).toBe(8);
    expect(s.stuck).toEqual([]);
    expectValid(cur, st, s);
  });

  it("em qualquer período, quem está em dia já cursou o que veio antes e segue a grade", () => {
    for (let current = 1; current <= 12; current++) {
      const st = defaultPlan(cur, current);
      const s = schedule(cur, st);
      for (const n of cur.nodes) {
        expect(s.done.has(n.id), `${n.id} no ${current}º`).toBe(n.period < current);
        if (n.period >= current) expect(s.at[n.id]).toBe(n.period);
      }
      expect(st.until).toBe(Math.max(8, current));
      expectValid(cur, st, s);
    }
  });
});

describe("o plano se adapta ao que foi cursado", () => {
  it("disciplina pendente entra no lugar da que dependia dela, e o resto se ajeita na carga máxima", () => {
    // 3º período, sem ter passado em Cálculo a Uma Variável (2º).
    const st = setDone(cur, defaultPlan(cur, 3), "MAT4161", false);
    expect(st.done).toEqual({ MAT4161: false });
    const s = schedule(cur, st);
    expect(s.at.MAT4161).toBe(3); // refaz agora, no lugar de Cálculo a Várias Variáveis
    expect(s.at.MAT4162).toBe(4);
    expect(s.at.MAT4202).toBe(5); // o 4º passaria de 30 créditos: a de menor prioridade vai adiante
    expect(s.load).toEqual({ 3: 30, 4: 28, 5: 30, 6: 26, 7: 28, 8: 22 });
    expect(s.end).toBe(8);
    const moved = cur.nodes.filter((n) => !s.done.has(n.id) && s.at[n.id] !== n.period).map((n) => n.id);
    expect(moved.sort()).toEqual(["MAT4161", "MAT4162", "MAT4202"]);
    expectValid(cur, st, s);
  });

  it("pendente que não cabe no período atual fica para o próximo", () => {
    // Lógica (1º) não puxa ninguém do 3º período para fora: não sobra carga agora.
    const st = setDone(cur, defaultPlan(cur, 3), "INF1009", false);
    const s = schedule(cur, st);
    expect(s.load[3]).toBe(28);
    expect(s.at.INF1009).toBe(4);
    expect(s.at.INF1022).toBe(5); // dependem de Lógica e continuam em dia
    expect(s.at.INF1771).toBe(5);
    expectValid(cur, st, s);
  });

  it("baixar a carga máxima não tira do período atual o que o aluno já está cursando", () => {
    const st = setMaxCredits(defaultPlan(cur, 4), 12);
    const s = schedule(cur, st);
    expect(s.load[4]).toBe(28);
    for (const period of Object.keys(s.load).map(Number)) if (period > 4) expect(s.load[period]).toBeLessThanOrEqual(12);
    expect(s.end).toBeGreaterThan(8);
    expectValid(cur, st, s);
  });

  it("créditos exigidos seguram estágio e projeto final quando a carga é baixa", () => {
    const st = setMaxCredits(defaultPlan(cur), 16);
    const s = schedule(cur, st);
    expect(creditsBefore(cur, s, s.at.INF1950)).toBeGreaterThanOrEqual(120);
    expect(creditsBefore(cur, s, s.at.INF1950 - 1)).toBeLessThan(120 + 16);
    expect(s.at.INF1951).toBeGreaterThan(s.at.INF1950);
    expect(s.stuck).toEqual([]);
    expectValid(cur, st, s);
  });

  it("marcar como cursada antes da hora tira a disciplina do plano", () => {
    const st = setDone(cur, defaultPlan(cur, 3), "INF1771", true);
    expect(st.done).toEqual({ INF1771: true });
    const s = schedule(cur, st);
    expect(s.done.has("INF1771")).toBe(true);
    expect(s.load[5]).toBe(22);
    expect(setDone(cur, st, "INF1771", false)).toEqual(defaultPlan(cur, 3)); // desmarcar volta ao padrão
  });

  it("respeita as regras em planos aleatórios", () => {
    let seed = 20261113;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
    for (let i = 0; i < 300; i++) {
      let st = defaultPlan(cur, 1 + Math.floor(rnd() * 10));
      st = setMaxCredits(st, pick([null, 8, 12, 20, 30]));
      for (let k = 0; k < 8; k++) {
        const n = pick(cur.nodes);
        const roll = rnd();
        if (roll < 0.35) st = setDone(cur, st, n.id, !isDone(n, st));
        else if (roll < 0.9) st = move(cur, st, n.id, st.current + Math.floor(rnd() * 8));
        else st = setCurrent(cur, st, 1 + Math.floor(rnd() * 12));
      }
      const s = schedule(cur, st);
      expect(s.stuck).toEqual([]);
      expectValid(cur, st, s);
      expect(schedule(cur, st)).toEqual(s);
      expect(sanitizePlan(cur, JSON.parse(JSON.stringify(persistable(cur, st))))).toEqual(persistable(cur, st)); // salvar e ler de volta não muda nada
      // sem carga máxima ninguém espera à toa: cada uma fica no primeiro período possível
      if (st.maxCredits == null) {
        for (const n of cur.nodes) {
          if (s.done.has(n.id) || n.minCredits > 0) continue;
          const after = Math.max(st.current, st.pins[n.id] ?? n.period, ...n.pre.map((p) => (s.at[p] ?? 0) + 1), ...n.co.map((c) => s.at[c] ?? 0));
          expect(s.at[n.id], n.id).toBe(after);
        }
      }
    }
  });
});

describe("mover disciplinas", () => {
  it("adiar uma disciplina leva junto o que depende dela", () => {
    const st = move(cur, defaultPlan(cur, 4), "INF1316", 6); // Sistemas Operacionais
    expect(st.pins).toEqual({ INF1316: 6 });
    const s = schedule(cur, st);
    expect(s.at.INF1316).toBe(6);
    expect(s.at.INF1643).toBe(7); // Redes
    expect(s.at.INF1416).toBe(8); // Segurança da Informação
    expect(s.at["JUR0205@7"]).toBe(8); // o 7º encheu: a optativa de menor prioridade cede o lugar
    expect(s.load).toEqual({ 4: 24, 5: 22, 6: 26, 7: 30, 8: 28 });
    expect(explain(cur, st, s, "INF1316")).toBe("Você escolheu o 6º período.");
    expect(explain(cur, st, s, "INF1643")).toBe("Vem depois de INF1316.");
    expect(explain(cur, st, s, "JUR0205@7")).toBe("Não coube antes: a carga máxima é de 30 créditos por período.");
    expect(explain(cur, st, s, "INF1015")).toBeNull();
    expectValid(cur, st, s);
  });

  it("devolver ao lugar de origem desfaz a escolha", () => {
    const base = defaultPlan(cur, 4);
    const moved = move(cur, base, "INF1316", 6);
    expect(move(cur, moved, "INF1316", 4)).toEqual(base);
    expect(unpin(moved, "INF1316")).toEqual(base);
    expect(move(cur, base, "NADA0000", 5)).toBe(base);
  });

  it("arrastar uma cursada para frente desmarca e fixa", () => {
    const st = move(cur, defaultPlan(cur, 5), "INF1010", 6);
    expect(st.done).toEqual({ INF1010: false });
    expect(st.pins).toEqual({ INF1010: 6 });
    const s = schedule(cur, st);
    expect(s.at.INF1010).toBe(6);
    expect(s.at.INF1771).toBe(7); // IA depende de Estruturas de Dados
    expectValid(cur, st, s);
  });

  it("diz para onde a disciplina pode ir e por que não pode", () => {
    const st = defaultPlan(cur, 2);
    const eda = dropTargets(cur, st, "INF1010");
    expect(Object.keys(eda).map(Number)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(eda[2]).toBe("Precisa de INF1037 antes (2º período).");
    expect([3, 4, 5, 6, 7, 8].every((p) => eda[p] === null)).toBe(true);

    const pf = dropTargets(cur, defaultPlan(cur), "INF1950"); // exige 120 créditos
    expect(pf[5]).toBe("Exige 120 créditos cursados; até aqui seriam 100.");
    expect(pf[6]).toBeNull();

    const modular = dropTargets(cur, move(cur, st, "INF1010", 4), "INF1040"); // co-requisito adiado
    expect(modular[3]).toBe("Precisa de INF1010 antes ou junto (4º período).");
    expect(modular[4]).toBeNull();
    expect(dropTargets(cur, st, "NADA0000")).toEqual({});
  });

  it("escolha impossível vira o primeiro período possível depois dela", () => {
    const st: PlanState = { ...defaultPlan(cur, 2), pins: { INF1010: 2 } };
    const s = schedule(cur, st);
    expect(s.at.INF1010).toBe(3);
    expect(explain(cur, st, s, "INF1010")).toBe("Vem depois de INF1037.");
  });
});

describe("mudar o período atual", () => {
  it("para frente: o que estava planejado para trás vira cursado", () => {
    const at3 = setDone(cur, defaultPlan(cur, 3), "MAT4161", false);
    const at5 = setCurrent(cur, at3, 5);
    // Cálculo I (3º) e II (4º) passaram; Álgebra Linear II tinha ido para o 5º e segue pendente.
    expect(persistable(cur, at5)).toEqual({ ...defaultPlan(cur, 5), done: { MAT4202: false } });
    // e cada uma ficou no período em que estava planejada
    expect(at5.donePeriods?.MAT4161).toBe(3);
    expect(Object.values(at5.donePeriods ?? {}).every((p) => p === 3 || p === 4)).toBe(true);
    expect(schedule(cur, at5).at.MAT4202).toBe(5);
  });

  it("para frente: escolha manual que ficou para trás some; a que continua na frente fica", () => {
    const st = move(cur, move(cur, defaultPlan(cur, 4), "INF1316", 6), "INF1771", 4); // IA adiantada para o 4º
    expect(st.pins).toEqual({ INF1316: 6, INF1771: 4 });
    const next = setCurrent(cur, st, 5);
    expect(next.pins).toEqual({ INF1316: 6 });
    expect(next.done).toEqual({ INF1771: true, INF1316: false });
    expect(next.until).toBe(8);
    expect(setCurrent(cur, st, 11).until).toBe(11);
  });

  it("para trás: volta a planejar o que só contava como cursado pelo período", () => {
    const st = setDone(cur, defaultPlan(cur, 5), "INF1721", true); // adiantou Análise de Algoritmos
    const back = setCurrent(cur, st, 3);
    expect(back).toEqual({ ...defaultPlan(cur, 3), done: { INF1721: true } });
    const pending = setCurrent(cur, setDone(cur, defaultPlan(cur, 5), "MAT4161", false), 2);
    expect(pending.done).toEqual({}); // no 2º ela já é "a cursar" por padrão
    expect(setCurrent(cur, st, 5)).toBe(st);
    expect(setCurrent(cur, st, 99).current).toBe(12);
  });
});

describe("plano inicial e plano salvo", () => {
  it("disciplina do aluno fora do período dele entra como cursando agora", () => {
    // No 3º período, refazendo Cálculo (2º) e adiantando Matemática Discreta (4º).
    const st = defaultPlan(cur, 3, ["INF1010", "MAT4161", "MAT1320", "XXX0000"]);
    expect(st.done).toEqual({ MAT4161: false });
    expect(st.pins).toEqual({ MAT4161: 3, MAT1320: 3 });
    const s = schedule(cur, st);
    expect(s.at.MAT4161).toBe(3);
    expect(s.at.MAT1320).toBe(3);
    expect(s.at.MAT4162).toBe(4);
    expectValid(cur, st, s);
  });

  it("projeta até o fim do plano quando ele passa do último período do currículo", () => {
    const late = defaultPlan(cur, 8, ["INF1950"]); // no 8º, ainda no Projeto Final I: o II fica para o 9º
    expect(schedule(cur, late).at).toEqual({ INF1950: 8, INF1951: 9, "FIL0300@8": 8, "ELO0900@8": 8, "ELL0900@8": 8, "EXT0100@8": 8 });
    expect(late.until).toBe(9);
    expect(defaultPlan(cur, null).current).toBe(1);
    expect(defaultPlan(cur, 40).current).toBe(12);
  });

  it("descarta o que não serve ao ler um plano salvo", () => {
    expect(sanitizePlan(cur, null)).toBeNull();
    expect(sanitizePlan(cur, "x")).toBeNull();
    expect(sanitizePlan(cur, { until: 8 })).toBeNull();
    expect(
      sanitizePlan(cur, {
        current: 3.4,
        until: 1,
        maxCredits: 500,
        done: { MAT4161: false, INF1010: false, INF1771: true, CRE1200: "sim", NADA0000: true },
        pins: { MAT4161: 4, INF1771: 6, INF1316: 2, INF1643: 6.5, INF1416: 99, "ELO0900@7": 8, NADA0000: 5 },
      }),
    ).toEqual({
      current: 3,
      until: 3,
      maxCredits: 60,
      done: { MAT4161: false, INF1771: true }, // INF1010 já é "a cursar" no 3º; o resto é lixo
      pins: { MAT4161: 4, "ELO0900@7": 8 }, // cursada não tem período; antes do atual ou fora do limite não vale
      extras: {},
    });
    expect(sanitizePlan(cur, { current: 2, done: [1], pins: "x" })).toEqual({ current: 2, until: 8, maxCredits: null, done: {}, pins: {}, extras: {} });
  });

  it("apaga um período à frente: os seguintes descem e o que não cabe fica para depois", () => {
    const st = move(cur, move(cur, defaultPlan(cur, 3), "INF1316", 6), "INF1771", 7);
    const cut = removePeriod(st, 5);
    expect(cut.until).toBe(7);
    expect(cut.pins).toEqual({ INF1316: 5, INF1771: 6 }); // o que era do 6º e do 7º desce junto
    expect(removePeriod(st, 6).pins).toEqual({ INF1771: 6 }); // o fixado no período apagado volta ao automático
    expect(removePeriod(st, 6, true).pins).toEqual({ INF1316: PARKED, INF1771: 6 }); // sem correção: fica sem período
    const s = schedule(cur, cut);
    expectValid(cur, cut, s);
    expect(columns(cur, cut, s).at(-1)!.kind).toBe("beyond"); // sobra disciplina além do 7º
    expect(removePeriod(st, 3)).toBe(st); // o atual não se apaga
    expect(removePeriod(st, 9)).toBe(st);
  });

  it("sem correção automática, a disciplina fica onde o aluno pôs e o erro é apontado", () => {
    const frozen = freeze(cur, defaultPlan(cur, 3));
    expect(schedule(cur, frozen, true).at).toEqual(schedule(cur, defaultPlan(cur, 3)).at);
    expect(problems(cur, schedule(cur, frozen, true))).toEqual({});
    const st = withPin(cur, frozen, "INF1316", 6); // Sistemas Operacionais para o 6º: Redes fica no 5º
    const s = schedule(cur, st, true);
    expect([s.at.INF1316, s.at.INF1643, s.at.INF1416]).toEqual([6, 5, 6]);
    expect(problems(cur, s)).toEqual({ INF1643: "Precisa de INF1316 antes (6º período)." });
    expect(s.load[6]).toBe(30);
    expect(schedule(cur, st).at.INF1643).toBe(7); // com a correção ligada, volta a ser empurrada

    // apagar períodos e criar um novo: o novo nasce vazio, e o que saiu fica sem período
    let cut = frozen;
    for (const p of [8, 7, 6, 5, 4]) cut = removePeriod(cut, p, true);
    const sc = schedule(cur, cut, true);
    expect(sc.load).toEqual({ 3: 28 });
    expect(sc.stuck).toHaveLength(34); // tudo o que era do 4º ao 8º
    const more = addPeriod(cut, true);
    expect(more.until).toBe(4);
    expect(schedule(cur, more, true).load).toEqual({ 3: 28 });
    expect(sanitizePlan(cur, JSON.parse(JSON.stringify(more)))).toEqual(more);
    const back = { ...more, pins: {} }; // religar a correção: tudo se encaixa de novo, dentro da carga
    expect(Math.max(...Object.values(schedule(cur, back).load))).toBeLessThanOrEqual(30);
  });

  it("limita até onde projetar", () => {
    const st = defaultPlan(cur, 3);
    expect(setUntil(st, 1).until).toBe(3);
    expect(setUntil(st, 99).until).toBe(20);
    expect(setUntil(st, 8)).toBe(st);
    expect(setMaxCredits(st, 30)).toBe(st);
    expect(setMaxCredits(st, null).maxCredits).toBeNull();
  });
});

describe("disciplinas de fora do currículo", () => {
  const fis: Extra = { code: "FIS1053", name: "Física 1", credits: 4, period: 4 };

  it("entram no plano como as outras, no período em que o aluno puser", () => {
    const st = addExtra(cur, defaultPlan(cur, 3), fis);
    const full = withExtras(cur, st);
    expect(full.nodes.find((n) => n.id === "FIS1053")).toMatchObject({ extra: true, credits: 4, pre: [], period: 4 });
    const s = schedule(full, st);
    expect(s.at.FIS1053).toBe(4);
    expect(s.load[4]).toBe(28); // ocupa a carga do período: a de menor prioridade cede o lugar
    expect(s.at.MAT4202).toBe(5);
    expect(summarize(full, st, s).total).toEqual({ count: 53, credits: 206 });
    expectValid(full, st, s);

    const later = move(full, st, "FIS1053", 6);
    expect(later.extras.FIS1053.period).toBe(6);
    expect(later.pins).toEqual({});
    expect(schedule(withExtras(cur, later), later).at.FIS1053).toBe(6);

    const done = setDone(full, st, "FIS1053", true);
    expect(schedule(full, done).done.has("FIS1053")).toBe(true);
    expect(schedule(withExtras(cur, setCurrent(full, st, 5)), setCurrent(full, st, 5)).done.has("FIS1053")).toBe(true); // o 4º passou
  });

  it("não repetem disciplina, somem com as marcações e sobrevivem a salvar e ler", () => {
    const st = addExtra(cur, defaultPlan(cur, 3), fis);
    expect(addExtra(cur, st, fis)).toBe(st);
    expect(addExtra(cur, st, { ...fis, code: "INF1010" })).toBe(st); // já é do currículo
    expect(addExtra(cur, st, { code: "", name: "  ", credits: 2, period: 3 })).toBe(st);
    const free = addExtra(cur, st, { code: "", name: "Intercâmbio", credits: 2, period: 5 });
    expect(Object.keys(free.extras)).toEqual(["FIS1053", "+intercâmbio"]);
    expect(sanitizePlan(cur, JSON.parse(JSON.stringify(free)))).toEqual(free);
    expect(samePlan(free, st)).toBe(false);

    const marked = setDone(withExtras(cur, st), st, "FIS1053", true);
    expect(removeExtra(marked, "FIS1053")).toEqual(defaultPlan(cur, 3));
    expect(removeExtra(st, "NADA")).toBe(st);
    expect(sanitizePlan(cur, { current: 3, extras: { INF1010: fis, X: { code: "X", name: "", credits: 4, period: 3 }, Y: { code: "Y", name: "Y", credits: 4.5, period: 3 }, Z: "z" } })?.extras).toEqual({});
  });
});

describe("desenho do fluxograma", () => {
  it("monta as colunas: cursadas, atual, futuras e o que ficou para depois", () => {
    const st = defaultPlan(cur, 3);
    const s = schedule(cur, st);
    const cols = columns(cur, st, s);
    expect(cols.map((c) => [c.period, c.kind])).toEqual([
      [1, "past"], [2, "past"], [3, "current"], [4, "future"], [5, "future"], [6, "future"], [7, "future"], [8, "future"],
    ]);
    expect(cols.map((c) => c.credits)).toEqual([22, 22, 28, 28, 26, 26, 28, 22]);
    expect(cols.flatMap((c) => c.ids).sort()).toEqual(cur.nodes.map((n) => n.id).sort());
    expect(columns(cur, st, s, true).map((c) => c.period)).toEqual([3, 4, 5, 6, 7, 8]);

    const short = setUntil(st, 6);
    const beyond = columns(cur, short, schedule(cur, short)).at(-1)!;
    expect([beyond.period, beyond.kind, beyond.credits]).toEqual([7, "beyond", 50]);
    expect(beyond.ids.slice(-2).every((id) => s.at[id] === 8)).toBe(true); // em ordem de período
  });

  it("cursada adiantada aparece no último período já cursado", () => {
    const early = setDone(cur, defaultPlan(cur, 3), "INF1771", true);
    expect(columns(cur, early, schedule(cur, early))[1].ids).toContain("INF1771");
    const first = setDone(cur, defaultPlan(cur, 1), "CRE1200", true); // aproveitamento de créditos
    const cols = columns(cur, first, schedule(cur, first));
    expect([cols[0].period, cols[0].kind, cols[0].ids]).toEqual([0, "past", ["CRE1200"]]);
    expect(columns(cur, first, schedule(cur, first), true)[0].period).toBe(1);
  });

  it("ordena as colunas sempre do mesmo jeito, com as optativas sem vínculo no fim", () => {
    const st = defaultPlan(cur);
    const a = columns(cur, st, schedule(cur, st));
    expect(columns(cur, st, schedule(cur, st))).toEqual(a);
    expect(a[6].ids.slice(-2).every((id) => node(id).group)).toBe(true);
  });

  it("não repete seta que já está implícita em outra", () => {
    const list = edges(cur);
    const has = (from: string, to: string) => list.some((e) => e.from === from && e.to === to);
    expect(node("INF1721").pre.sort()).toEqual(["INF1037", "INF1631"]);
    expect(has("INF1631", "INF1721")).toBe(true);
    expect(has("INF1037", "INF1721")).toBe(false); // INF1631 já exige INF1037
    expect(list.filter((e) => e.kind === "pre")).toHaveLength(39);
    expect(list.filter((e) => e.kind === "co")).toHaveLength(6);
  });

  it("acha a cadeia inteira antes e depois de uma disciplina", () => {
    const { before, after } = related(cur, "INF1631"); // Estruturas Discretas
    expect([...before].sort()).toEqual(["CTC4002", "INF1037", "MAT1320"]);
    expect([...after].sort()).toEqual(["INF1015", "INF1721"]);
    expect(related(cur, "INF1034")).toEqual({ before: new Set(), after: new Set() });
  });

  it("resume o que foi cursado, o que está em curso e o que falta", () => {
    const st = defaultPlan(cur, 3);
    expect(summarize(cur, st, schedule(cur, st))).toEqual({
      done: { count: 11, credits: 44 },
      current: { count: 7, credits: 28 },
      planned: { count: 34, credits: 130 },
      total: { count: 52, credits: 202 },
    });
  });

  it("explica disciplina pendente e cursada adiantada", () => {
    const st = setDone(cur, setDone(cur, defaultPlan(cur, 3), "INF1009", false), "INF1771", true);
    const s = schedule(cur, st);
    expect(explain(cur, st, s, "INF1771")).toBe("Você marcou como cursada antes do período recomendado.");
    expect(explain(cur, st, s, "INF1037")).toBeNull();
    expect(explain(cur, st, s, "INF1009")).toBe("Não coube antes: a carga máxima é de 30 créditos por período.");
    const free = setMaxCredits(st, null);
    expect(explain(cur, free, schedule(cur, free), "INF1009")).toBe("Pendente: o currículo recomenda o 1º período.");
  });
});

describe("currículos pequenos, para os casos de borda", () => {
  const subject = (code: string, period: number | null, credits = 4, min: number | null = null): SubjectRow => ({ subject_code: code, period, credits, min_credits: min, subjects: { name: `Disciplina ${code}` } });
  const req = (subject_code: string, requires_code: string, kind = "pre"): PrereqRow => ({ subject_code, requires_code, kind });

  it("co-requisito anda junto; pré-requisito, um período depois", () => {
    const c = buildCurriculum("Teste", [subject("AAA0001", 1), subject("AAA0002", 1), subject("AAA0003", 2)], [], [req("AAA0002", "AAA0001", "co"), req("AAA0003", "AAA0002")]);
    const st = move(c, defaultPlan(c), "AAA0001", 3);
    expect(schedule(c, st).at).toEqual({ AAA0001: 3, AAA0002: 3, AAA0003: 4 });
  });

  it("período vazio aceita uma disciplina maior que a carga máxima", () => {
    const c = buildCurriculum("Teste", [subject("AAA0001", 1, 12), subject("AAA0002", 2, 12), subject("AAA0003", 2, 2)], [], []);
    const s = schedule(c, setMaxCredits(defaultPlan(c), 8));
    expect(s.at).toEqual({ AAA0001: 1, AAA0002: 2, AAA0003: 3 });
  });

  it("exigência impossível deixa a disciplina sem período, sem travar", () => {
    const c = buildCurriculum("Teste", [subject("AAA0001", 1), subject("AAA0002", 2, 4, 400), subject("AAA0003", 3)], [], [req("AAA0003", "AAA0002")]);
    const st = defaultPlan(c);
    const s = schedule(c, st);
    expect(s.at).toEqual({ AAA0001: 1 });
    expect(s.stuck.sort()).toEqual(["AAA0002", "AAA0003"]);
    expect(columns(c, st, s).at(-1)).toMatchObject({ kind: "beyond", ids: ["AAA0002", "AAA0003"] });
    expect(explain(c, st, s, "AAA0002")).toBe("Não há período em que ela possa ser cursada com este plano.");
  });

  it("ignora código desconhecido, repetição e ciclo nos pré-requisitos", () => {
    const c = buildCurriculum(
      "Teste",
      [subject("AAA0001", 1), subject("AAA0002", 2), subject("AAA0003", null, 2)],
      [{ code: "GGG0001", name: "Optativas", period: 2, credits: 4 }, { code: "GGG0001", name: "Optativas", period: 3, credits: 8 }],
      [req("AAA0002", "AAA0001"), req("AAA0002", "AAA0001", "co"), req("AAA0002", "ZZZ9999"), req("AAA0001", "AAA0001"), req("GGG0001", "AAA0001")],
    );
    expect(c.nodes.map((n) => n.id)).toEqual(["AAA0001", "AAA0002", "GGG0001@2", "GGG0001@3"]);
    expect(c.loose).toEqual([{ code: "AAA0003", name: "Disciplina AAA0003", credits: 2 }]);
    expect(c.nodes[1]).toMatchObject({ pre: ["AAA0001"], co: [] });
    expect(c.nodes[3].pre).toEqual(["AAA0001"]); // a regra do grupo vale para cada bloco dele

    const loop = buildCurriculum("Teste", [subject("AAA0001", 1), subject("AAA0002", 1)], [], [req("AAA0001", "AAA0002"), req("AAA0002", "AAA0001")]);
    expect(schedule(loop, defaultPlan(loop)).stuck.sort()).toEqual(["AAA0001", "AAA0002"]);
    expect(edges(loop)).toHaveLength(2);
    expect(related(loop, "AAA0001").before).toEqual(new Set(["AAA0002"]));
  });
});

describe("ligação com as matérias já cursadas", () => {
  const rows = (...list: [string, number | null][]) => list.map(([code, period]) => ({ code, period }));
  const at = (st: PlanState, id: string) => {
    const full = withExtras(cur, st);
    return columnOf(full.nodes.find((n) => n.id === id)!, st, schedule(full, st));
  };

  it("o plano marca como cursado exatamente o que está nas cursadas", () => {
    const done = rows(["CTC4002", 1], ["INF1010", 2]);
    const st = applyCompleted(cur, plan({ current: 3 }), done);
    const s = schedule(cur, st);
    expect(s.done.has("CTC4002")).toBe(true); // 1º período, na lista
    expect(s.done.has("INF1009")).toBe(false); // 1º período, fora da lista: não cursou
    expect(s.done.has("INF1010")).toBe(true); // 3º período, mas já está na lista
    expect(completedChanges(cur, st, done)).toEqual({ add: [], update: [], remove: [] });
  });

  it("ao salvar, o que foi marcado entra (com o período) e o que foi desmarcado sai", () => {
    const done = rows(["CTC4002", 1], ["INF1009", 1]);
    let st = applyCompleted(cur, plan({ current: 2 }), done);
    st = setDone(cur, st, "INF1009", false);
    st = setDone(cur, st, "INF1012", true);
    expect(completedChanges(cur, st, done)).toEqual({ add: [{ code: "INF1012", period: 1 }], update: [], remove: ["INF1009"] });
  });

  it("cada cursada fica na coluna do período em que foi cursada", () => {
    const st = applyCompleted(cur, plan({ current: 3 }), rows(["CTC4002", 2], ["INF1010", 2], ["INF1009", null]));
    expect(at(st, "CTC4002")).toBe(2); // 1º do currículo, feita no 2º
    expect(at(st, "INF1010")).toBe(2); // 3º do currículo, adiantada
    expect(at(st, "INF1009")).toBe(1); // sem período informado: o do currículo
    const s = schedule(cur, st);
    expect(explain(cur, st, s, "INF1010")).toBe("Você marcou como cursada antes do período recomendado.");
    expect(explain(cur, st, s, "CTC4002")).toBeNull();
  });

  it("passou no período atual: a cursada fica na coluna atual, sem pesar na carga", () => {
    const first = cur.nodes.filter((n) => n.period === 1).reduce((sum, n) => sum + n.credits, 0);
    const st = applyCompleted(cur, plan({ current: 1 }), rows(["CTC4002", 1]));
    const col = columns(cur, st, schedule(cur, st)).find((c) => c.period === 1)!;
    expect(col).toMatchObject({ kind: "current", credits: first - node("CTC4002").credits });
    expect(col.ids).toContain("CTC4002");
    // "Já cursei" no período atual faz o mesmo, e ao salvar vai com o período atual
    const viaDock = setDone(cur, plan({ current: 1 }), "CTC4002", true, 1);
    expect(at(viaDock, "CTC4002")).toBe(1);
    expect(completedChanges(cur, viaDock, [])).toEqual({ add: [{ code: "CTC4002", period: 1 }], update: [], remove: [] });
  });

  it("levar uma cursada para outra coluna já cursada muda o período dela", () => {
    const done = rows(["CTC4002", 1]);
    const st = setDone(cur, applyCompleted(cur, plan({ current: 3 }), done), "CTC4002", true, 2);
    expect(at(st, "CTC4002")).toBe(2);
    expect(completedChanges(cur, st, done)).toEqual({ add: [], update: [{ code: "CTC4002", period: 2 }], remove: [] });
  });

  it("avançar o período: o que estava planejado vira cursado no período em que estava", () => {
    // INF1009 (1º do currículo) foi deixada para o 2º
    const st = setCurrent(cur, withPin(cur, plan(), "INF1009", 2), 3);
    expect(at(st, "INF1009")).toBe(2);
    expect(at(st, "CTC4002")).toBe(1);
    const { add } = completedChanges(cur, st, []);
    expect(add).toContainEqual({ code: "INF1009", period: 2 });
    expect(add).toContainEqual({ code: "CTC4002", period: 1 });
  });

  it("voltar o período: a cursada não fica depois do atual", () => {
    const done = rows(["CTC4002", 4]);
    const st = setCurrent(cur, applyCompleted(cur, plan({ current: 5 }), done), 3);
    expect(at(st, "CTC4002")).toBe(3);
    expect(completedChanges(cur, st, done).update).toEqual([{ code: "CTC4002", period: 3 }]);
  });

  it("cursada de fora do currículo aparece e não vai para o plano salvo", () => {
    const done = rows(["CTC4002", 1], ["ENG1231", 2]);
    const outside: Extra = { code: "ENG1231", name: "Engenharia", credits: 4, period: 2, auto: true };
    const st = applyCompleted(cur, addExtra(cur, plan({ current: 3 }), outside), done);
    expect(schedule(withExtras(cur, st), st).done.has("ENG1231")).toBe(true);
    expect(at(st, "ENG1231")).toBe(2);
    expect(completedChanges(cur, st, done)).toEqual({ add: [], update: [], remove: [] });
    // salvo sem ela (está nas cursadas) e sem os períodos; um plano salvo com ela não a traz de volta
    const saved = persistable(cur, st);
    expect(saved.extras).toEqual({});
    expect(saved.donePeriods).toBeUndefined();
    expect(sanitizePlan(cur, st)?.extras).toEqual({});
    // tirada do plano: sai das cursadas
    expect(completedChanges(cur, removeExtra(st, "ENG1231"), done).remove).toEqual(["ENG1231"]);
    // desmarcada: fica no plano como disciplina de fora, a cursar, e sai das cursadas
    const undone = setDone(withExtras(cur, st), st, "ENG1231", false);
    expect(persistable(cur, undone).extras).toEqual({ ENG1231: { code: "ENG1231", name: "Engenharia", credits: 4, period: 2 } });
    expect(completedChanges(cur, undone, done).remove).toEqual(["ENG1231"]);
  });

  it("as cursadas de fora não contam no limite de disciplinas de fora", () => {
    let st = plan();
    for (let i = 0; i < MAX_EXTRAS; i++) st = addExtra(cur, st, { code: `ZZZ${String(i).padStart(4, "0")}`, name: `Z${i}`, credits: 2, period: 2 });
    expect(addExtra(cur, st, { code: "YYY0001", name: "Y", credits: 2, period: 2 })).toBe(st);
    expect(Object.keys(addExtra(cur, st, { code: "YYY0001", name: "Y", credits: 2, period: 1, auto: true }).extras)).toHaveLength(MAX_EXTRAS + 1);
  });
});
