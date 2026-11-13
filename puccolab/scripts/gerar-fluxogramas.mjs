#!/usr/bin/env node
/**
 * Gera a migração com o fluxograma de todos os cursos: créditos de cada disciplina, blocos de
 * optativas e pré/co-requisitos (as setas). Uso:
 *
 *   node scripts/gerar-fluxogramas.mjs disciplinas-puc.csv ementas-puc [saida.sql]
 *
 * Entradas:
 *   - o CSV de scripts/baixar-disciplinas-puc.mjs (currículo atual de cada curso, com créditos e
 *     os blocos de optativas, tipo "grupo");
 *   - a pasta de scripts/baixar-ementas-puc.mjs (uma ementa por código, com pré e co-requisitos).
 *
 * Como os requisitos são lidos (a mesma regra da 0021, feita à mão para Ciência da Computação):
 *   - A PUC lista alternativas ("INF1007 ou INF1037"), quase sempre a mesma disciplina em
 *     currículos diferentes. Vale só a alternativa formada por disciplinas (ou blocos) DESTE
 *     currículo; havendo mais de uma, a que exige menos.
 *   - "100 créditos" na alternativa escolhida vira o mínimo de créditos cursados (min_credits).
 *   - Nivelamento de Português e de Matemática não entra.
 *   - Requisito que contradiz a periodização oficial (exige algo de um período igual ou
 *     posterior; co-requisito, posterior) é descartado e listado no fim, porque o fluxograma não
 *     conseguiria respeitar. Isso também garante que não há ciclo.
 * Os cursos de CURATED já têm os dados conferidos à mão numa migração e ficam de fora.
 *
 * Saída padrão: src/lib/supabase/migrations/0023_fluxograma_todos_os_cursos.sql.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tidyName } from "./importar-disciplinas.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Cursos com fluxograma feito à mão (0021): não são gerados aqui. */
const CURATED = ["Ciência da Computação"];

const ENTITIES = { nbsp: " ", ordm: "º", ndash: "–", amp: "&", quot: '"' };
const text = (html) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&([a-zA-Z]+);/g, (_, e) => ENTITIES[e] ?? " ")
    .replace(/\s+/g, " ")
    .trim();
const CODE = /\b[A-Z]{3}[0-9]{4}\b/g;

/** Alternativas de uma seção ("A e B ou C e 100 créditos"): códigos e créditos exigidos de cada uma. */
function alternatives(section) {
  if (!section || /Nenhum/i.test(section)) return [];
  return section
    .split(/\bou\b/)
    .map((alt) => ({
      codes: [...new Set(alt.match(CODE) ?? [])],
      credits: Number(alt.match(/(\d+)\s*cr[ée]ditos/i)?.[1]) || null,
    }))
    .filter((a) => a.codes.length || a.credits);
}

/** Lê uma ementa: créditos da disciplina e as alternativas de pré e co-requisitos. */
export function parseEmenta(html) {
  const t = text(html);
  const credits = Number(t.match(/\|[^|]*?(\d+)\s*cr[ée]ditos/i)?.[1]) || null;
  const pre = t.match(/Pr[ée]-requisitos(.*?)(Co-requisitos|[ÚU]ltima atualiza|$)/i)?.[1] ?? "";
  const co = t.match(/Co-requisitos(.*?)([ÚU]ltima atualiza|$)/i)?.[1] ?? "";
  return { credits, pre: alternatives(pre), co: alternatives(co) };
}

/**
 * A alternativa que vale: só códigos do currículo. Prefere a que tem disciplinas (vira seta) à que
 * só exige créditos ("118 créditos"); depois, a que exige menos: menos disciplinas, disciplinas de
 * períodos mais cedo (INF1037 do 2º antes de INF1010 do 3º) e menos créditos.
 */
export function pickAlternative(alts, inCurriculum, self, periodOf = () => 0) {
  const fits = alts.filter((a) => a.codes.every((c) => c !== self && inCurriculum(c)));
  const latest = (a) => Math.max(0, ...a.codes.map(periodOf));
  const total = (a) => a.codes.reduce((sum, c) => sum + periodOf(c), 0);
  fits.sort(
    (a, b) =>
      (a.codes.length ? 0 : 1) - (b.codes.length ? 0 : 1) ||
      a.codes.length - b.codes.length ||
      latest(a) - latest(b) ||
      total(a) - total(b) ||
      (a.credits ?? 0) - (b.credits ?? 0),
  );
  return fits[0] ?? null;
}

/** Nome do bloco sem o texto do link do site ("(Clique no código ...)"), no limite de 120 caracteres. */
export function groupName(name) {
  const clean = tidyName(name.replace(/\s*\(clique[^)]*\)?/i, "").trim());
  return clean.length <= 120 ? clean : `${clean.slice(0, 119).trimEnd()}…`;
}

/** Monta o fluxograma de um curso a partir das linhas do CSV e das ementas. */
export function buildCourse(rows, ementas) {
  const subjects = new Map(); // código -> { period, credits }
  const groups = new Map(); // "código@período" -> { code, name, period, credits }
  for (const r of rows) {
    if (r.kind === "grupo") {
      const key = `${r.code}@${r.period}`;
      const g = groups.get(key);
      if (g) g.credits += r.credits ?? 0; // o mesmo bloco duas vezes no período: soma
      else groups.set(key, { code: r.code, name: groupName(r.name), period: r.period, credits: r.credits ?? 0 });
    } else if (!subjects.has(r.code)) {
      subjects.set(r.code, { period: r.period, credits: r.credits ?? ementas.get(r.code)?.credits ?? null, minCredits: null });
    }
  }
  // Períodos em que o código aparece (bloco sem período não conta: não tem como checar a ordem).
  const periodsOf = (code) =>
    [
      ...(subjects.has(code) ? [subjects.get(code).period] : []),
      ...[...groups.values()].filter((g) => g.code === code).map((g) => g.period),
    ].filter((p) => p != null);
  const inCurriculum = (code) => subjects.has(code) || [...groups.values()].some((g) => g.code === code);

  const edges = new Map(); // "S<-R" -> { subject, requires, kind }
  const dropped = [];
  const nodes = [...new Set([...subjects.keys(), ...[...groups.values()].map((g) => g.code)])];
  for (const code of nodes) {
    const ementa = ementas.get(code);
    if (!ementa) continue;
    const latestPeriod = (c) => Math.max(...periodsOf(c));
    const pre = pickAlternative(ementa.pre, inCurriculum, code, latestPeriod);
    if (pre?.credits && subjects.has(code)) subjects.get(code).minCredits = pre.credits;
    const co = pickAlternative(ementa.co, inCurriculum, code, latestPeriod);
    const sPeriod = Math.min(...periodsOf(code));
    for (const [kind, alt] of [["pre", pre], ["co", co]]) {
      for (const req of alt?.codes ?? []) {
        const key = `${code}<-${req}`;
        if (edges.has(key)) continue; // pré-requisito ganha de co-requisito
        const rPeriod = Math.max(...periodsOf(req));
        if (!Number.isFinite(sPeriod) || !Number.isFinite(rPeriod)) continue; // bloco sem período: sem seta
        if (kind === "pre" ? rPeriod >= sPeriod : rPeriod > sPeriod) {
          dropped.push(`${code} (${sPeriod}º) exige ${req} (${rPeriod}º) como ${kind === "pre" ? "pré" : "co"}-requisito`);
          continue;
        }
        edges.set(key, { subject: code, requires: req, kind });
      }
    }
  }
  return { subjects, groups: [...groups.values()], edges: [...edges.values()], dropped };
}

function readCsv(file) {
  const [head, ...lines] = readFileSync(file, "utf8").trim().split("\n");
  const cols = head.split(";");
  const at = (name) => cols.indexOf(name);
  const split = (line) => line.match(/("([^"]|"")*"|[^;]*)(;|$)/g).slice(0, cols.length).map((f) => f.replace(/;$/, "").replace(/^"|"$/g, "").replace(/""/g, '"'));
  return lines.map((l) => {
    const f = split(l);
    return {
      code: f[at("codigo")],
      name: f[at("nome")],
      course: f[at("curso")],
      period: Number(f[at("periodo")]) || null,
      credits: Number(f[at("creditos")]) || null,
      kind: f[at("tipo")] || "disciplina",
    };
  });
}

const sql = (s) => `'${String(s).replace(/'/g, "''")}'`;
const num = (n) => (n == null ? "null" : String(n));

function main() {
  const [csv, dir, output = join(root, "src/lib/supabase/migrations/0023_fluxograma_todos_os_cursos.sql")] = process.argv.slice(2);
  if (!csv || !dir) {
    console.error("Uso: node scripts/gerar-fluxogramas.mjs <disciplinas-puc.csv> <pasta-de-ementas> [saida.sql]");
    process.exit(1);
  }
  const ementas = new Map(
    readdirSync(dir)
      .filter((f) => /^[A-Z]{3}[0-9]{4}\.html$/.test(f))
      .map((f) => [f.slice(0, 7), parseEmenta(readFileSync(join(dir, f), "utf8"))]),
  );
  // Disciplinas do currículo têm período; blocos podem não ter.
  const rows = readCsv(csv).filter((r) => r.course && (r.period || r.kind === "grupo"));
  const courses = [...new Set(rows.map((r) => r.course))].filter((c) => !CURATED.includes(c)).sort((a, b) => a.localeCompare(b));

  const parts = [];
  const report = [];
  let missing = new Set();
  for (const course of courses) {
    const courseRows = rows.filter((r) => r.course === course);
    courseRows.forEach((r) => !ementas.has(r.code) && missing.add(r.code));
    const { subjects, groups, edges, dropped } = buildCourse(courseRows, ementas);
    report.push(`${course}: ${subjects.size} disciplinas, ${groups.length} blocos, ${edges.length} requisitos${dropped.length ? `, ${dropped.length} descartados` : ""}`);
    dropped.forEach((d) => report.push(`    descartado: ${d}`));

    const c = sql(course);
    const codes = [...subjects.keys()].map(sql).join(", ");
    const block = [`-- ---------- ${course} ----------`];
    // O currículo inteiro (período, créditos, mínimo de créditos): a 0023 não depende de qual versão
    // da 0019 rodou antes (a primeira errava o período de alguns cursos).
    block.push(`delete from public.course_subjects where course = ${c} and subject_code not in (${codes});
insert into public.course_subjects (course, subject_code, period, credits, min_credits) values
${[...subjects].map(([code, s]) => `  (${c}, ${sql(code)}, ${s.period}, ${num(s.credits)}, ${num(s.minCredits)})`).join(",\n")}
on conflict (course, subject_code) do update
  set period = excluded.period, credits = excluded.credits, min_credits = excluded.min_credits;`);
    block.push(`delete from public.course_groups where course = ${c};`);
    if (groups.length) {
      block.push(`insert into public.course_groups (course, code, name, period, credits) values
${groups.map((g) => `  (${c}, ${sql(g.code)}, ${sql(g.name)}, ${num(g.period)}, ${g.credits})`).join(",\n")};`);
    }
    block.push(`delete from public.course_prerequisites where course = ${c};`);
    if (edges.length) {
      block.push(`insert into public.course_prerequisites (course, subject_code, requires_code, kind) values
${edges.map((e) => `  (${c}, ${sql(e.subject)}, ${sql(e.requires)}, ${sql(e.kind)})`).join(",\n")};`);
    }
    parts.push(block.join("\n"));
  }

  writeFileSync(
    output,
    `-- 0023: fluxograma de todos os cursos: currículo com créditos, blocos de optativas e pré/co-requisitos
-- (as setas).
-- Rode depois da 0022. Gerado por scripts/gerar-fluxogramas.mjs a partir das periodizações e das
-- ementas do site da PUC-Rio. Não edite à mão: gere de novo. Pode rodar mais de uma vez.
-- ${CURATED.join(", ")} fica de fora: os dados dele foram conferidos à mão na 0021.
--
-- Regra dos requisitos (a mesma da 0021): das alternativas que a PUC lista, vale a formada só por
-- disciplinas do currículo do curso, a que exige menos; nivelamento de Português e Matemática não
-- entra; requisito que contradiz a periodização oficial é descartado.
-- Tudo numa transação: se algo falhar, nada fica pela metade.

begin;

${parts.join("\n\n")}

-- Confere: todo requisito aponta para disciplina ou bloco do mesmo curso e respeita a periodização.
do $$
declare bad text;
begin
  with nodes as (
    select course, subject_code as code, period from public.course_subjects
    union
    select course, code, period from public.course_groups
  )
  select string_agg(p.course || ': ' || p.subject_code || ' <- ' || p.requires_code, ', ') into bad
    from public.course_prerequisites p
   where not exists (select 1 from nodes n where n.course = p.course and n.code = p.subject_code)
      or not exists (select 1 from nodes n where n.course = p.course and n.code = p.requires_code)
      or (p.kind = 'pre' and (select max(period) from nodes n where n.course = p.course and n.code = p.requires_code)
                          >= (select min(period) from nodes n where n.course = p.course and n.code = p.subject_code))
      or (p.kind = 'co' and (select max(period) from nodes n where n.course = p.course and n.code = p.requires_code)
                          > (select min(period) from nodes n where n.course = p.course and n.code = p.subject_code));
  if bad is not null then
    raise exception 'course_prerequisites com erro: %', bad;
  end if;
end $$;

commit;
`,
  );
  console.log(report.join("\n"));
  if (missing.size) console.warn(`\n${missing.size} códigos do currículo sem ementa na pasta (sem requisitos): ${[...missing].slice(0, 20).join(", ")}${missing.size > 20 ? "…" : ""}`);
  console.log(`\n${courses.length} cursos -> ${output}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
