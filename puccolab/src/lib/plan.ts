/**
 * Fluxograma do curso: o currículo (disciplinas, créditos e pré-requisitos) e o plano do aluno.
 *
 * O plano guarda só as escolhas do aluno (PlanState). Em que período cada disciplina cai é
 * sempre recalculado por `schedule`, então marcar uma disciplina como não cursada ou arrastar
 * outra para frente reorganiza sozinho tudo o que depende delas.
 */

/** Último período em que o aluno pode dizer que está ("12º+" no cadastro). */
export const MAX_CURRENT = 12;
/** Até onde dá para projetar (mesmo limite da coluna course_plans.until_period). */
export const MAX_UNTIL = 20;
/**
 * Carga máxima por período, em créditos. 30 é o limite de matrícula por semestre na PUC-Rio
 * (as atividades complementares ficam fora dele); o aluno pode escolher menos.
 */
export const DEFAULT_MAX_CREDITS = 30;
/**
 * Valor de `pins` para "sem período": com a correção automática desligada, é onde fica a
 * disciplina cujo período foi apagado (ou que não cabia nos períodos criados), até o aluno
 * arrastá-la para algum. Com a correção ligada, não vale nada.
 */
export const PARKED = MAX_UNTIL + 1;
/** Períodos de um curso que ainda não tem currículo cadastrado (o aluno cria ou apaga os que precisar). */
export const DEFAULT_PERIODS = 8;

/** Disciplina, ou bloco de optativas/eletivas, no fluxograma. */
export type FlowNode = {
  /** Código da disciplina; "CÓDIGO@período" para um bloco de optativas. */
  id: string;
  code: string;
  name: string;
  credits: number;
  /** Período recomendado pelo currículo. */
  period: number;
  /** Bloco de optativas ou eletivas: quem escolhe a disciplina é o aluno. */
  group: boolean;
  /** Disciplina de fora do currículo, que o aluno acrescentou ao plano. */
  extra?: boolean;
  /** Disciplina de fora que veio das "Matérias já cursadas" (ver Extra.auto). */
  auto?: boolean;
  /** Créditos já cursados que a disciplina exige (0: nenhum). */
  minCredits: number;
  /** Pré-requisitos: precisam vir em um período anterior. */
  pre: string[];
  /** Co-requisitos: em um período anterior ou no mesmo. */
  co: string[];
};

export type Curriculum = {
  course: string;
  /** Número de períodos da periodização oficial. */
  periods: number;
  nodes: FlowNode[];
  /** Blocos sem período fixo (ex.: atividades complementares): só informativos. */
  loose: { code: string; name: string; credits: number }[];
};

/** As escolhas do aluno; é o que fica salvo. */
export type PlanState = {
  /** Período em que o aluno está. */
  current: number;
  /** Até que período projetar. */
  until: number;
  /** Carga máxima por período, em créditos (null: sem limite). */
  maxCredits: number | null;
  /** Exceções ao padrão, que é "cursada se o período recomendado já passou". */
  done: Record<string, boolean>;
  /** Período escolhido à mão. */
  pins: Record<string, number>;
  /** Disciplinas de fora do currículo que o aluno acrescentou, pela chave que as identifica no plano. */
  extras: Record<string, Extra>;
  /**
   * Em que período cada disciplina cursada foi feita, quando se sabe: das "Matérias já cursadas",
   * do avanço do período atual ou de soltar o cartão numa coluna já cursada. Não fica salvo no
   * plano (na conta, o período está nas "Matérias já cursadas").
   */
  donePeriods?: Record<string, number>;
};

/**
 * Disciplina de fora do currículo: `period` é o período em que o aluno a colocou. `auto`: veio das
 * "Matérias já cursadas" (cursada fora do currículo); aparece no fluxograma, mas enquanto está
 * cursada não fica salva no plano, porque já está guardada lá.
 */
export type Extra = { code: string; name: string; credits: number; period: number; auto?: boolean };
/** Quantas disciplinas de fora o plano aceita (sem contar as que vieram das já cursadas). */
export const MAX_EXTRAS = 30;

export type Schedule = {
  /** Período de cada disciplina que falta cursar. */
  at: Record<string, number>;
  done: Set<string>;
  /** Créditos a cursar em cada período. */
  load: Record<number, number>;
  /** Último período com disciplina a cursar; null se não falta nenhuma. */
  end: number | null;
  /** Sem período possível (ex.: exige mais créditos do que o currículo tem). */
  stuck: string[];
};

// ---------- Currículo a partir das tabelas ----------

export type SubjectRow = {
  subject_code: string;
  period: number | null;
  credits: number | null;
  min_credits: number | null;
  subjects: { name: string } | null;
};
export type GroupRow = { code: string; name: string; period: number | null; credits: number };
export type PrereqRow = { subject_code: string; requires_code: string; kind: string };

/** Monta o currículo com as linhas de course_subjects, course_groups e course_prerequisites. */
export function buildCurriculum(course: string, subjects: SubjectRow[], groups: GroupRow[], prereqs: PrereqRow[]): Curriculum {
  const nodes: FlowNode[] = [];
  const loose: Curriculum["loose"] = [];
  /** Código -> ids no fluxograma (um grupo pode ter um bloco em cada período). */
  const ids = new Map<string, string[]>();
  const add = (n: Omit<FlowNode, "pre" | "co">) => {
    nodes.push({ ...n, pre: [], co: [] });
    ids.set(n.code, [...(ids.get(n.code) ?? []), n.id]);
  };

  for (const s of subjects) {
    const name = s.subjects?.name ?? s.subject_code;
    if (s.period == null) loose.push({ code: s.subject_code, name, credits: s.credits ?? 0 });
    else add({ id: s.subject_code, code: s.subject_code, name, credits: s.credits ?? 0, period: s.period, group: false, minCredits: s.min_credits ?? 0 });
  }
  for (const g of groups) {
    if (g.period == null) loose.push({ code: g.code, name: g.name, credits: g.credits });
    else add({ id: `${g.code}@${g.period}`, code: g.code, name: g.name, credits: g.credits, period: g.period, group: true, minCredits: 0 });
  }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const p of prereqs) {
    for (const id of ids.get(p.subject_code) ?? []) {
      const node = byId.get(id)!;
      for (const req of ids.get(p.requires_code) ?? []) {
        if (req === id) continue;
        const list = p.kind === "co" ? node.co : node.pre;
        if (!list.includes(req)) list.push(req);
      }
    }
  }
  // Exigida antes e também "antes ou junto": vale a regra mais forte.
  for (const n of nodes) n.co = n.co.filter((c) => !n.pre.includes(c));

  nodes.sort(byCurriculum);
  return { course, periods: nodes.length ? Math.max(...nodes.map((n) => n.period)) : DEFAULT_PERIODS, nodes, loose };
}

/** Ordem da grade: período, disciplinas antes dos blocos de optativas, código. */
function byCurriculum(a: FlowNode, b: FlowNode) {
  return a.period - b.period || Number(a.group) - Number(b.group) || a.id.localeCompare(b.id);
}

// ---------- Cálculo dos períodos ----------

/** Cursada: o que o aluno marcou ou, sem marcação, o que o currículo previa para antes do período atual. */
export function isDone(node: FlowNode, st: PlanState) {
  return st.done[node.id] ?? node.period < st.current;
}

/**
 * Maior sequência de disciplinas que dependem desta, entre as que faltam. Quem tem a cadeia
 * mais longa pela frente tem prioridade: atrasá-la atrasa a conclusão do curso.
 */
function chainLengths(todo: FlowNode[]) {
  const dependents = new Map<string, { id: string; step: number }[]>();
  const link = (from: string, id: string, step: number) => dependents.set(from, [...(dependents.get(from) ?? []), { id, step }]);
  for (const n of todo) {
    n.pre.forEach((p) => link(p, n.id, 1));
    n.co.forEach((c) => link(c, n.id, 0)); // no mesmo período: não alonga a cadeia
  }
  const length = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (id: string): number => {
    const known = length.get(id);
    if (known != null) return known;
    if (visiting.has(id)) return 0; // ciclo nos dados: não entra na conta
    visiting.add(id);
    const out = Math.max(0, ...(dependents.get(id) ?? []).map((d) => visit(d.id) + d.step));
    visiting.delete(id);
    length.set(id, out);
    return out;
  };
  todo.forEach((n) => visit(n.id));
  return length;
}

/**
 * Distribui o que falta cursar pelos períodos, do atual em diante.
 *
 * Cada disciplina vai para o primeiro período em que cabe, respeitando:
 *  - nunca antes do período recomendado (ou do escolhido à mão) nem do período atual;
 *  - pré-requisitos em período anterior, co-requisitos até o mesmo período;
 *  - créditos cursados exigidos (estágio, projeto final);
 *  - a carga máxima do período: quando não cabe tudo, ficam primeiro as disciplinas com mais
 *    coisa dependendo delas, depois as mais antigas, e os blocos de optativas por último.
 * Entram mesmo acima da carga máxima: o que o aluno fixou à mão e, no período atual, as
 * disciplinas que o currículo prevê para ele (é o que o aluno já está cursando). Uma
 * disciplina pendente de períodos anteriores só entra no período atual se sobrar carga, o
 * que acontece quando ela ocupa o lugar de outra que dependia dela.
 *
 * Com `manual` (correção automática desligada), o que o aluno fixou fica exatamente onde ele
 * pôs, mesmo sem os pré-requisitos ou acima da carga: `problems` aponta o que ficou errado.
 */
export function schedule(cur: Curriculum, st: PlanState, manual = false): Schedule {
  const first = st.current;
  const done = new Set(cur.nodes.filter((n) => isDone(n, st)).map((n) => n.id));
  const todo = cur.nodes.filter((n) => !done.has(n.id));
  const chain = chainLengths(todo);
  const queue = [...todo].sort((a, b) => chain.get(b.id)! - chain.get(a.id)! || Number(a.group) - Number(b.group) || a.period - b.period || a.id.localeCompare(b.id));

  const pinOf = (n: FlowNode) => (st.pins[n.id] === PARKED ? undefined : st.pins[n.id]);
  const parked = new Set<string>();
  const fixed = (n: FlowNode, period: number) => pinOf(n) != null || !!n.extra || (period === first && n.period === first);
  const earliest = (n: FlowNode) => Math.max(first, pinOf(n) ?? n.period);
  const lastEarliest = Math.max(first, ...queue.map(earliest));

  const at: Record<string, number> = {};
  const load: Record<number, number> = {};
  let completed = cur.nodes.reduce((sum, n) => sum + (done.has(n.id) ? n.credits : 0), 0);
  let left = queue.length;
  const preset: Record<number, number> = {};
  if (manual) {
    for (const n of queue) {
      if (st.pins[n.id] == null && !n.extra) continue;
      left--;
      if (st.pins[n.id] === PARKED) {
        parked.add(n.id); // sem período: fica de fora até o aluno arrastar
        continue;
      }
      const period = earliest(n);
      at[n.id] = period;
      preset[period] = (preset[period] ?? 0) + n.credits;
    }
  }

  for (let period = first; left > 0; period++) {
    let used = preset[period] ?? 0;
    const ready = (n: FlowNode) =>
      earliest(n) <= period &&
      completed >= n.minCredits &&
      n.pre.every((p) => done.has(p) || at[p] < period) &&
      n.co.every((c) => done.has(c) || at[c] <= period);

    // Repete enquanto entrar alguém: um co-requisito colocado agora libera quem depende dele.
    let placed = true;
    while (placed) {
      placed = false;
      for (const forced of [true, false]) {
        for (const n of queue) {
          if (at[n.id] != null || parked.has(n.id) || fixed(n, period) !== forced || !ready(n)) continue;
          // Período ainda vazio sempre aceita uma disciplina, mesmo maior que a carga máxima.
          if (!forced && st.maxCredits != null && used > 0 && used + n.credits > st.maxCredits) continue;
          at[n.id] = period;
          used += n.credits;
          left--;
          placed = true;
        }
      }
    }
    if (used > 0) load[period] = used;
    completed += used;
    // Período vazio depois de todos os "não antes de": o que sobrou nunca vai poder entrar.
    if (used === 0 && period >= lastEarliest) break;
  }

  if (manual) for (const [period, credits] of Object.entries(preset)) load[Number(period)] ??= credits;
  const periods = Object.values(at);
  return {
    at,
    done,
    load,
    end: periods.length ? Math.max(...periods) : null,
    stuck: queue.filter((n) => at[n.id] == null).map((n) => n.id),
  };
}

// ---------- Ações do aluno ----------

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

function without<T>(map: Record<string, T>, key: string) {
  const out = { ...map };
  delete out[key];
  return out;
}

/** O plano com (ou sem, com null) o período em que a disciplina foi cursada. */
function withDonePeriod(st: PlanState, id: string, period: number | null): PlanState {
  if (period == null) return st.donePeriods && id in st.donePeriods ? { ...st, donePeriods: without(st.donePeriods, id) } : st;
  const value = clamp(period, 1, st.current);
  return st.donePeriods?.[id] === value ? st : { ...st, donePeriods: { ...st.donePeriods, [id]: value } };
}

/**
 * Marca (ou desmarca) uma disciplina como cursada. Cursada não tem período escolhido; `period` é
 * o período em que ela foi cursada, se o aluno disse (sem ele, fica o que já se sabia).
 */
export function setDone(cur: Curriculum, st: PlanState, id: string, value: boolean, period?: number): PlanState {
  const node = cur.nodes.find((n) => n.id === id);
  if (!node) return st;
  const byDefault = node.period < st.current;
  const next = {
    ...st,
    done: value === byDefault ? without(st.done, id) : { ...st.done, [id]: value },
    pins: value ? without(st.pins, id) : st.pins,
  };
  return value ? (period != null ? withDonePeriod(next, id, period) : next) : withDonePeriod(next, id, null);
}

/** O plano com a disciplina fixada no período (sem conferir se ela pode ir para lá). */
export function withPin(cur: Curriculum, st: PlanState, id: string, period: number): PlanState {
  const base = setDone(cur, st, id, false);
  return { ...base, pins: { ...base.pins, [id]: period } };
}

/**
 * Leva a disciplina para o período. Se ela já cairia ali sozinha, não fica fixada: assim
 * devolver uma disciplina ao lugar de origem desfaz a escolha.
 */
export function move(cur: Curriculum, st: PlanState, id: string, period: number): PlanState {
  const node = cur.nodes.find((n) => n.id === id);
  if (!node) return st;
  const target = clamp(period, st.current, MAX_UNTIL);
  // Disciplina de fora não tem período recomendado: o lugar dela é onde o aluno a puser.
  if (node.extra && st.extras[id]) {
    return withDonePeriod({ ...st, done: without(st.done, id), pins: without(st.pins, id), extras: { ...st.extras, [id]: { ...st.extras[id], period: target } } }, id, null);
  }
  const free = unpin(setDone(cur, st, id, false), id);
  if (schedule(cur, free).at[id] === target) return free;
  return withPin(cur, st, id, target);
}

/**
 * O currículo mais as disciplinas de fora que o aluno acrescentou. Elas entram como qualquer
 * outra (créditos, carga do período, cursada ou não), só que sem pré-requisitos.
 */
export function withExtras(cur: Curriculum, st: Pick<PlanState, "extras">): Curriculum {
  const added = Object.entries(st.extras).filter(([id]) => !cur.nodes.some((n) => n.id === id));
  if (!added.length) return cur;
  const nodes = added.map(([id, e]): FlowNode => ({
    id,
    code: e.code,
    name: e.name,
    credits: e.credits,
    period: e.period,
    group: false,
    extra: true,
    ...(e.auto ? { auto: true } : {}),
    minCredits: 0,
    pre: [],
    co: [],
  }));
  return { ...cur, nodes: [...cur.nodes, ...nodes].sort(byCurriculum) };
}

/** Chave de uma disciplina de fora: o código, ou o nome quando ela não tem código. */
export const extraId = (code: string, name: string) => (code ? code : `+${name.trim().toLowerCase()}`).slice(0, 80);

/** Acrescenta ao plano uma disciplina de fora do currículo (ou devolve o mesmo plano se não couber). */
export function addExtra(cur: Curriculum, st: PlanState, extra: Extra): PlanState {
  const id = extraId(extra.code, extra.name);
  const full = !extra.auto && Object.values(st.extras).filter((e) => !e.auto).length >= MAX_EXTRAS;
  if (!extra.name.trim() || st.extras[id] || cur.nodes.some((n) => n.id === id) || full) return st;
  return { ...st, extras: { ...st.extras, [id]: { ...extra, name: extra.name.trim(), period: clamp(extra.period, 1, MAX_UNTIL), credits: clamp(extra.credits, 0, 60) } } };
}

/** Tira do plano uma disciplina de fora, com as marcações dela. */
export function removeExtra(st: PlanState, id: string): PlanState {
  if (!st.extras[id]) return st;
  return withDonePeriod({ ...st, extras: without(st.extras, id), done: without(st.done, id), pins: without(st.pins, id) }, id, null);
}

/** Tira a escolha manual: a disciplina volta a ser encaixada automaticamente. */
export function unpin(st: PlanState, id: string): PlanState {
  return id in st.pins ? { ...st, pins: without(st.pins, id) } : st;
}

const label = (n: FlowNode) => (n.group ? n.name : n.code);

/** Por que a disciplina não pode ficar neste período (no plano `st`, já com ela fixada lá). */
function blockReason(cur: Curriculum, s: Schedule, node: FlowNode, period: number) {
  return brokenRule(cur, s, node, period) ?? "Não pode ser cursada neste período.";
}

/** A regra que a disciplina descumpre neste período (pré-requisito, co-requisito ou créditos), ou null. */
function brokenRule(cur: Curriculum, s: Schedule, node: FlowNode, period: number) {
  const byId = new Map(cur.nodes.map((n) => [n.id, n]));
  const where = (id: string) => (s.at[id] != null ? `${s.at[id]}º período` : "sem período");
  for (const p of node.pre) {
    if (!s.done.has(p) && !(s.at[p] < period)) return `Precisa de ${label(byId.get(p)!)} antes (${where(p)}).`;
  }
  for (const c of node.co) {
    if (!s.done.has(c) && !(s.at[c] <= period)) return `Precisa de ${label(byId.get(c)!)} antes ou junto (${where(c)}).`;
  }
  if (node.minCredits > 0) {
    const have = creditsBefore(cur, s, period);
    if (have < node.minCredits) return `Exige ${node.minCredits} créditos cursados; até aqui seriam ${have}.`;
  }
  return null;
}

/** Sem correção automática: as disciplinas que ficaram fora da regra, com o motivo. */
export function problems(cur: Curriculum, s: Schedule): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of cur.nodes) {
    const broken = s.at[n.id] != null ? brokenRule(cur, s, n, s.at[n.id]) : null;
    if (broken) out[n.id] = broken;
  }
  return out;
}

/** Fixa todas as disciplinas a cursar onde estão agora (é o que desligar a correção automática faz). */
export function freeze(cur: Curriculum, st: PlanState): PlanState {
  const s = schedule(cur, st);
  const pins = { ...st.pins };
  // O que está além do último período criado fica "sem período": não entra sozinho em período novo.
  for (const n of cur.nodes) if (!s.done.has(n.id) && !n.extra) pins[n.id] = s.at[n.id] <= st.until ? s.at[n.id] : PARKED;
  return { ...st, pins };
}

/**
 * Cria mais um período. Sem correção automática ele nasce vazio: o que estava para depois do
 * último período fica "sem período" em vez de cair nele.
 */
export function addPeriod(st: PlanState, manual = false): PlanState {
  if (st.until >= MAX_UNTIL) return st;
  const pins = manual ? Object.fromEntries(Object.entries(st.pins).map(([id, p]) => [id, p > st.until ? PARKED : p])) : st.pins;
  return { ...st, until: st.until + 1, pins };
}

/** Créditos cursados antes do período: os já feitos mais os planejados para antes dele. */
export function creditsBefore(cur: Curriculum, s: Schedule, period: number) {
  return cur.nodes.reduce((sum, n) => sum + (s.done.has(n.id) || s.at[n.id] < period ? n.credits : 0), 0);
}

/**
 * Para onde a disciplina pode ir, do período atual até o fim da projeção: por período,
 * null (pode) ou o motivo de não poder.
 */
export function dropTargets(cur: Curriculum, st: PlanState, id: string): Record<number, string | null> {
  const node = cur.nodes.find((n) => n.id === id);
  const out: Record<number, string | null> = {};
  if (!node) return out;
  for (let period = st.current; period <= Math.max(st.until, st.current); period++) {
    const next = withPin(cur, st, id, period);
    const s = schedule(cur, next);
    out[period] = s.at[id] === period ? null : blockReason(cur, s, node, period);
  }
  return out;
}

/**
 * Muda o período em que o aluno está.
 *
 * Para frente: o que estava planejado para os períodos que passaram vira cursado (quem não
 * passou em alguma desmarca depois). Para trás: o que só era "cursada" por causa do período
 * volta a ser planejado; o que o aluno marcou à mão fica como está.
 */
export function setCurrent(cur: Curriculum, st: PlanState, value: number): PlanState {
  const current = clamp(value, 1, MAX_CURRENT);
  if (current === st.current) return st;
  const before = schedule(cur, st);
  const done: Record<string, boolean> = {};
  const pins: Record<string, number> = {};
  const donePeriods: Record<string, number> = {};
  for (const n of cur.nodes) {
    const isNowDone =
      current > st.current
        ? before.done.has(n.id) || before.at[n.id] < current
        : (st.done[n.id] ?? n.period < current);
    // Só fica guardado o que foge do padrão do novo período.
    if (isNowDone !== n.period < current) done[n.id] = isNowDone;
    if (!isNowDone && st.pins[n.id] >= current) pins[n.id] = st.pins[n.id];
    // Período em que foi cursada: o que já se sabia (nunca depois do atual) ou, para o que acabou de
    // virar cursada, o período em que ela estava planejada.
    const known = st.donePeriods?.[n.id];
    if (isNowDone && known != null) donePeriods[n.id] = Math.min(known, current);
    else if (isNowDone && !before.done.has(n.id) && before.at[n.id] != null) donePeriods[n.id] = before.at[n.id];
  }
  const out: PlanState = { ...st, current, until: Math.max(st.until, current), done, pins };
  delete out.donePeriods;
  return Object.keys(donePeriods).length ? { ...out, donePeriods } : out;
}

export function setUntil(st: PlanState, value: number): PlanState {
  const until = clamp(value, st.current, MAX_UNTIL);
  return until === st.until ? st : { ...st, until };
}

/**
 * Apaga um período à frente do atual: os seguintes passam a valer um número a menos. O que
 * o aluno tinha posto nele vai para o período que ocupa o lugar; o resto se encaixa de novo
 * (e o que não couber fica para depois do último período).
 */
export function removePeriod(st: PlanState, period: number, manual = false): PlanState {
  if (period <= st.current || period > st.until) return st;
  const shift = (p: number) => (p > period && p !== PARKED ? p - 1 : p);
  // O que o aluno tinha fixado no período apagado: sem correção automática fica "sem período";
  // com ela, volta a ser encaixado sozinho (respeitando a carga máxima).
  const kept = Object.entries(st.pins).filter(([, p]) => manual || p !== period);
  return {
    ...st,
    until: st.until - 1,
    pins: Object.fromEntries(kept.map(([id, p]) => [id, p === period ? PARKED : shift(p)])),
    extras: Object.fromEntries(Object.entries(st.extras).map(([id, e]) => [id, { ...e, period: shift(e.period) }])),
  };
}

export function setMaxCredits(st: PlanState, value: number | null): PlanState {
  const maxCredits = value == null ? null : clamp(value, 1, 60);
  return maxCredits === st.maxCredits ? st : { ...st, maxCredits };
}

/**
 * Plano inicial de quem ainda não mexeu no fluxograma: o período vem do perfil e tudo o que o
 * currículo previa para antes dele conta como cursado.
 *
 * `enrolled` são as "Minhas disciplinas" do aluno: uma delas fora do período dele (de um
 * período anterior, que ele está refazendo, ou adiantada) entra como "cursando agora".
 */
export function defaultPlan(cur: Curriculum, period: number | null = null, enrolled: string[] = []): PlanState {
  const current = clamp(period ?? 1, 1, MAX_CURRENT);
  let st: PlanState = { current, until: Math.max(cur.periods, current), maxCredits: DEFAULT_MAX_CREDITS, done: {}, pins: {}, extras: {} };
  for (const code of enrolled) {
    const node = cur.nodes.find((n) => n.id === code && !n.group);
    if (node && node.period !== current) st = withPin(cur, st, node.id, current);
  }
  // Mostra o plano inteiro de saída: se ele termina depois do último período do currículo, projeta até lá.
  return { ...st, until: clamp(Math.max(st.until, schedule(cur, st).end ?? 0), current, MAX_UNTIL) };
}

/** Lê um plano salvo (banco ou navegador), descartando o que não serve para este currículo. */
export function sanitizePlan(cur: Curriculum, raw: unknown): PlanState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.current !== "number" || !Number.isFinite(r.current)) return null;
  const current = clamp(r.current, 1, MAX_CURRENT);
  const until = clamp(typeof r.until === "number" && Number.isFinite(r.until) ? r.until : cur.periods, current, MAX_UNTIL);
  const maxCredits = typeof r.maxCredits === "number" && Number.isFinite(r.maxCredits) ? clamp(r.maxCredits, 1, 60) : null;
  const extras: Record<string, Extra> = {};
  for (const [id, v] of Object.entries(isRecord(r.extras) ? r.extras : {})) {
    // As que vieram das já cursadas (auto) não valem salvas: voltam de lá ao abrir o fluxograma.
    if (Object.keys(extras).length >= MAX_EXTRAS || id.length > 80 || cur.nodes.some((n) => n.id === id) || !isRecord(v) || v.auto) continue;
    const { code, name, credits, period } = v;
    if (typeof code !== "string" || typeof name !== "string" || !name.trim() || typeof credits !== "number" || typeof period !== "number") continue;
    if (!Number.isInteger(credits) || credits < 0 || credits > 60 || !Number.isInteger(period) || period < 1 || period > MAX_UNTIL) continue;
    extras[id] = { code: code.slice(0, 12), name: name.trim().slice(0, 120), credits, period };
  }
  const known = new Map(withExtras(cur, { extras }).nodes.map((n) => [n.id, n]));
  const done: Record<string, boolean> = {};
  const pins: Record<string, number> = {};
  for (const [id, v] of Object.entries(isRecord(r.done) ? r.done : {})) {
    const node = known.get(id);
    if (node && typeof v === "boolean" && v !== node.period < current) done[id] = v;
  }
  for (const [id, v] of Object.entries(isRecord(r.pins) ? r.pins : {})) {
    const node = known.get(id);
    if (node && typeof v === "number" && Number.isInteger(v) && v >= current && v <= PARKED && !(done[id] ?? node.period < current)) pins[id] = v;
  }
  return { current, until, maxCredits, done, pins, extras };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

const flat = (extras: Record<string, Extra>) =>
  Object.fromEntries(Object.entries(extras).map(([id, e]) => [id, `${e.code}|${e.name}|${e.credits}|${e.period}|${e.auto ? 1 : 0}`]));

/** Dois planos com as mesmas escolhas (a ordem das chaves não importa). */
export function samePlan(a: PlanState, b: PlanState) {
  const sameMap = (x: Record<string, unknown>, y: Record<string, unknown>) => {
    const keys = Object.keys(x);
    return keys.length === Object.keys(y).length && keys.every((k) => x[k] === y[k]);
  };
  return (
    a.current === b.current &&
    a.until === b.until &&
    a.maxCredits === b.maxCredits &&
    sameMap(a.done, b.done) &&
    sameMap(a.pins, b.pins) &&
    sameMap(flat(a.extras), flat(b.extras)) &&
    sameMap(a.donePeriods ?? {}, b.donePeriods ?? {})
  );
}

/**
 * O que vai para course_plans: sem as disciplinas que vieram das já cursadas e continuam cursadas
 * (estão guardadas lá) e sem o período das cursadas (também está lá). Uma que vinha de lá e o aluno
 * desmarcou ou levou para frente passa a ser do plano.
 */
export function persistable(cur: Curriculum, st: PlanState): PlanState {
  const full = withExtras(cur, st);
  const extras: Record<string, Extra> = {};
  let out: PlanState = { ...st };
  delete out.donePeriods;
  for (const [id, { auto, ...e }] of Object.entries(st.extras)) {
    const node = full.nodes.find((n) => n.id === id);
    if (auto && node && isDone(node, st)) out = { ...out, done: without(out.done, id), pins: without(out.pins, id) };
    else extras[id] = e;
  }
  return { ...out, extras };
}

// ---------- Para desenhar ----------

export type ColumnKind = "past" | "current" | "future" | "beyond";
export type Column = {
  /** Número do período; 0 = "antes do 1º"; depois do fim da projeção = `until + 1`. */
  period: number;
  kind: ColumnKind;
  ids: string[];
  credits: number;
};

/** Coluna em que a disciplina aparece; null se ficou sem período. */
export function columnOf(node: FlowNode, st: PlanState, s: Schedule): number | null {
  if (s.done.has(node.id)) {
    // No período em que foi cursada, quando se sabe (o atual: o aluno passou nela agora).
    const known = st.donePeriods?.[node.id];
    if (known != null && known >= 1 && known <= st.current) return known;
    // Senão: cursada adiantada (ou aproveitada) fica no último período já cursado.
    return node.period < st.current ? node.period : Math.max(st.current - 1, 0);
  }
  const period = s.at[node.id];
  if (period == null) return null;
  return Math.min(period, st.until + 1);
}

/**
 * As colunas do fluxograma, do 1º período (ou do atual, com `hidePast`) até o fim da
 * projeção, mais uma última com o que ficou para depois. A ordem dentro de cada coluna
 * aproxima cada disciplina dos pré-requisitos dela, para as setas cruzarem menos.
 */
export function columns(cur: Curriculum, st: PlanState, s: Schedule, hidePast = false): Column[] {
  const byPeriod = new Map<number, FlowNode[]>();
  for (const n of cur.nodes) {
    const col = columnOf(n, st, s) ?? st.until + 1;
    byPeriod.set(col, [...(byPeriod.get(col) ?? []), n]);
  }
  const out: Column[] = [];
  const push = (period: number, kind: ColumnKind) => {
    const nodes = (byPeriod.get(period) ?? []).sort(kind === "beyond" ? (a, b) => (s.at[a.id] ?? 99) - (s.at[b.id] ?? 99) || byCurriculum(a, b) : byCurriculum);
    // No período atual, a cursada (o aluno já passou nela) não pesa na carga do que falta.
    out.push({ period, kind, ids: nodes.map((n) => n.id), credits: nodes.reduce((sum, n) => sum + (kind === "past" || !s.done.has(n.id) ? n.credits : 0), 0) });
  };
  if (!hidePast) {
    if (byPeriod.has(0)) push(0, "past");
    for (let p = 1; p < st.current; p++) push(p, "past");
  }
  for (let p = st.current; p <= st.until; p++) push(p, p === st.current ? "current" : "future");
  if (byPeriod.has(st.until + 1)) push(st.until + 1, "beyond");
  untangle(cur, out);
  return out;
}

/**
 * Reordena cada coluna pela posição média dos vizinhos (pré-requisitos à esquerda, depois
 * dependentes à direita): o método do baricentro, de desenho de grafos em camadas. A coluna
 * "depois" fica como está, em ordem de período.
 */
function untangle(cur: Curriculum, cols: Column[]) {
  const byId = new Map(cur.nodes.map((n) => [n.id, n]));
  const colOf = new Map<string, number>();
  cols.forEach((c, i) => c.ids.forEach((id) => colOf.set(id, i)));
  const children = new Map<string, string[]>();
  for (const n of cur.nodes) for (const p of [...n.pre, ...n.co]) children.set(p, [...(children.get(p) ?? []), n.id]);

  const position = () => {
    const pos = new Map<string, number>();
    for (const c of cols) c.ids.forEach((id, i) => pos.set(id, (i + 0.5) / c.ids.length));
    return pos;
  };
  const sweep = (order: number[], neighbors: (id: string) => string[], side: (other: number, own: number) => boolean) => {
    for (const i of order) {
      const col = cols[i];
      if (col.kind === "beyond") continue;
      const pos = position();
      const key = new Map<string, number>();
      for (const id of col.ids) {
        const around = neighbors(id).filter((o) => colOf.has(o) && side(colOf.get(o)!, i));
        key.set(id, around.length ? around.reduce((sum, o) => sum + pos.get(o)!, 0) / around.length : pos.get(id)!);
      }
      // sort é estável: empates mantêm a ordem anterior
      col.ids.sort((a, b) => key.get(a)! - key.get(b)!);
    }
  };
  const forward = cols.map((_, i) => i);
  const parents = (id: string) => [...byId.get(id)!.pre, ...byId.get(id)!.co];
  const kids = (id: string) => children.get(id) ?? [];
  sweep(forward, parents, (other, own) => other < own);
  sweep([...forward].reverse(), kids, (other, own) => other > own);
  sweep(forward, parents, (other, own) => other < own);
}

export type Edge = { from: string; to: string; kind: "pre" | "co" };

/**
 * As setas do fluxograma. Um pré-requisito que já é exigido por outro pré-requisito da mesma
 * disciplina não ganha seta própria (A → B → C dispensa A → C): o caminho já passa por ele.
 */
export function edges(cur: Curriculum): Edge[] {
  const byId = new Map(cur.nodes.map((n) => [n.id, n]));
  const memo = new Map<string, Set<string>>();
  const before = (id: string, seen = new Set<string>()): Set<string> => {
    const known = memo.get(id);
    if (known) return known;
    const out = new Set<string>();
    if (seen.has(id)) return out; // ciclo nos dados
    seen.add(id);
    for (const p of byId.get(id)?.pre ?? []) {
      out.add(p);
      before(p, seen).forEach((x) => out.add(x));
    }
    memo.set(id, out);
    return out;
  };
  const out: Edge[] = [];
  for (const n of cur.nodes) {
    for (const p of n.pre) {
      if (!n.pre.some((other) => other !== p && before(other).has(p))) out.push({ from: p, to: n.id, kind: "pre" });
    }
    for (const c of n.co) out.push({ from: c, to: n.id, kind: "co" });
  }
  return out;
}

/** Tudo o que vem antes da disciplina (a cadeia inteira de pré e co-requisitos) e tudo o que ela libera. */
export function related(cur: Curriculum, id: string): { before: Set<string>; after: Set<string> } {
  const byId = new Map(cur.nodes.map((n) => [n.id, n]));
  const children = new Map<string, string[]>();
  for (const n of cur.nodes) for (const p of [...n.pre, ...n.co]) children.set(p, [...(children.get(p) ?? []), n.id]);
  const walk = (next: (id: string) => string[]) => {
    const seen = new Set<string>();
    const stack = [...next(id)];
    while (stack.length) {
      const x = stack.pop()!;
      if (x === id || seen.has(x)) continue;
      seen.add(x);
      stack.push(...next(x));
    }
    return seen;
  };
  return {
    before: walk((x) => [...(byId.get(x)?.pre ?? []), ...(byId.get(x)?.co ?? [])]),
    after: walk((x) => children.get(x) ?? []),
  };
}

/** Quem exige esta disciplina diretamente. */
export function dependentsOf(cur: Curriculum, id: string) {
  return cur.nodes.filter((n) => n.pre.includes(id) || n.co.includes(id));
}

export type Totals = { count: number; credits: number };
export type Summary = { done: Totals; current: Totals; planned: Totals; total: Totals };

/** Quantas disciplinas e créditos já foram, estão em curso e faltam. */
export function summarize(cur: Curriculum, st: PlanState, s: Schedule): Summary {
  const zero = (): Totals => ({ count: 0, credits: 0 });
  const out: Summary = { done: zero(), current: zero(), planned: zero(), total: zero() };
  for (const n of cur.nodes) {
    const bucket = s.done.has(n.id) ? out.done : s.at[n.id] === st.current ? out.current : out.planned;
    for (const t of [bucket, out.total]) {
      t.count++;
      t.credits += n.credits;
    }
  }
  return out;
}

/**
 * Explica, em uma frase, por que a disciplina está onde está quando não é o período
 * recomendado; null quando não há o que explicar.
 */
export function explain(cur: Curriculum, st: PlanState, s: Schedule, id: string): string | null {
  const node = cur.nodes.find((n) => n.id === id);
  if (!node) return null;
  if (s.done.has(id)) return !node.extra && (columnOf(node, st, s) ?? 0) < node.period ? "Você marcou como cursada antes do período recomendado." : null;
  const period = s.at[id];
  if (period == null) return "Não há período em que ela possa ser cursada com este plano.";
  const pin = st.pins[id];
  const wanted = Math.max(st.current, pin ?? node.period);
  if (period === wanted) {
    if (pin != null) return `Você escolheu o ${pin}º período.`;
    return node.period < st.current ? `Pendente: o currículo recomenda o ${node.period}º período.` : null;
  }
  // Foi parar depois do que se queria: acha o que segurou.
  const byId = new Map(cur.nodes.map((n) => [n.id, n]));
  const late = [...node.pre.filter((p) => s.at[p] === period - 1), ...node.co.filter((c) => s.at[c] === period)];
  if (late.length) return `Vem depois de ${late.map((p) => label(byId.get(p)!)).join(" e ")}.`;
  if (node.minCredits > 0 && creditsBefore(cur, s, period - 1) < node.minCredits) return `Exige ${node.minCredits} créditos cursados.`;
  return st.maxCredits != null ? `Não coube antes: a carga máxima é de ${st.maxCredits} créditos por período.` : null;
}

// ---------- Ligação com as "Matérias já cursadas" ----------

/** Uma das "Matérias já cursadas" (completed_subjects): o período é null quando não foi informado. */
export type CompletedRow = { code: string; period: number | null };

/**
 * Leva as "Matérias já cursadas" (completed_subjects) para o plano: cada disciplina com código fica
 * cursada se, e só se, está na lista, no período de lá. Blocos de optativas não têm código e ficam
 * como estão. As cursadas que não estão no currículo nem no plano entram antes, com `addExtra`
 * (`auto`), para aparecerem também.
 */
export function applyCompleted(cur: Curriculum, st: PlanState, completed: CompletedRow[]): PlanState {
  const periods = new Map(completed.map((c) => [c.code, c.period]));
  const full = withExtras(cur, st);
  let out = st;
  for (const n of full.nodes) {
    if (n.group || !n.code) continue;
    const want = periods.has(n.code);
    if (isDone(n, out) !== want) out = setDone(full, out, n.id, want);
    if (want) out = withDonePeriod(out, n.id, periods.get(n.code) ?? null);
  }
  return out;
}

/**
 * O caminho contrário, ao salvar o fluxograma: o que entra nas cursadas (com o período da coluna em
 * que a disciplina aparece, até o atual), o que muda de período e o que sai delas. Sai também a
 * cursada que não está mais no plano (era de fora do currículo e o aluno a tirou).
 */
export function completedChanges(cur: Curriculum, st: PlanState, completed: CompletedRow[]) {
  const stored = new Map(completed.map((c) => [c.code, c.period]));
  const full = withExtras(cur, st);
  const s = schedule(full, st);
  const add: CompletedRow[] = [];
  const update: { code: string; period: number }[] = [];
  const remove: string[] = [];
  const seen = new Set<string>();
  for (const n of full.nodes) {
    if (n.code) seen.add(n.code);
    if (n.group || !n.code) continue;
    const done = s.done.has(n.id);
    if (done && !stored.has(n.code)) {
      const col = columnOf(n, st, s);
      add.push({ code: n.code, period: col !== null && col >= 1 && col <= st.current ? col : null });
    } else if (done) {
      const known = st.donePeriods?.[n.id];
      const was = stored.get(n.code) ?? null;
      // Período novo (arrastou para outra coluna) ou o guardado passou do atual (o aluno voltou o "Estou no").
      const period = known ?? (was != null && was > st.current ? st.current : null);
      if (period != null && period !== was) update.push({ code: n.code, period });
    } else if (stored.has(n.code)) {
      remove.push(n.code);
    }
  }
  for (const code of stored.keys()) if (!seen.has(code)) remove.push(code);
  return { add, update, remove };
}
