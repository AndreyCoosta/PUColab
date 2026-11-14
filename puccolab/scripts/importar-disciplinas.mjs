#!/usr/bin/env node
/**
 * Gera a migração SQL com o catálogo de disciplinas da PUC (e, se o arquivo trouxer, o currículo
 * de cada curso) a partir de um CSV, TSV ou JSON. Uso:
 *
 *   node scripts/importar-disciplinas.mjs disciplinas.csv [saida.sql]
 *
 * O CSV de scripts/baixar-disciplinas-puc.mjs já sai no formato certo.
 *
 * Entrada:
 *   - CSV/TSV (separador , ; ou tab), com ou sem cabeçalho. Com cabeçalho, as colunas "codigo",
 *     "nome" e, opcionais, "departamento", "curso" e "periodo" são usadas pelo nome. Sem
 *     cabeçalho, o código é o campo no formato ABC1234 e o nome é o campo seguinte.
 *   - JSON: lista de objetos { codigo|code, nome|name, departamento|dept?, curso?, periodo? }.
 *
 * - A mesma disciplina pode aparecer várias vezes (uma por curso): o nome escolhido é o mais
 *   comum, preferindo a grafia que não está toda em maiúsculas e a com acentos.
 * - O departamento vem da coluna, se houver; senão, do prefixo do código (src/lib/departamentos.json).
 * - Linhas com curso e período formam o currículo do curso (tabela course_subjects). O currículo
 *   de cada curso do arquivo é substituído pelo do arquivo; cursos fora do arquivo não mudam.
 *
 * Saída padrão: src/lib/supabase/migrations/0019_todas_disciplinas.sql. A migração pode rodar
 * mais de uma vez.
 * Disciplina que já existe só muda (nome e departamento) se ainda está em "Outras", isto é, se foi
 * criada por um usuário ao publicar; as já organizadas por migração ficam como estão. Nenhuma
 * disciplina é apagada.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEPTS = JSON.parse(readFileSync(join(root, "src/lib/departamentos.json"), "utf8"));
const CODE_RE = /^[A-Z]{3}[0-9]{4}$/;
const CHUNK = 500;

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const deptOf = (code) => (/^[A-Z]{3}$/.test(code.slice(0, 3)) && DEPTS[code.slice(0, 3)]) || "Outras";

const SMALL = new Set(["a", "à", "às", "ao", "aos", "o", "os", "as", "e", "de", "da", "das", "do", "dos", "em", "na", "nas", "no", "nos", "para", "por", "com", "sem", "sob", "ou"]);
const ROMAN = /^(i{1,3}|iv|vi{0,3}|ix|xi{0,3})$/i;

/** Nome "LEGISLAÇÃO SOCIAL I" vira "Legislação Social I"; "Desenho Ii" vira "Desenho II". */
export function tidyName(name) {
  const caps = name === name.toUpperCase() && /[A-ZÀ-Ú]{4}/.test(name);
  const words = name.split(" ").map((w, i) => {
    if (ROMAN.test(w) && (caps || w !== w.toLowerCase())) return w.toUpperCase();
    if (!caps) return w;
    const lower = w.toLowerCase();
    return i > 0 && SMALL.has(lower) ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
  });
  return words.join(" ");
}

const words = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Melhor grafia entre as variações de um nome (grafia -> vezes que aparece): sem ser só maiúsculas,
 * sem abreviação ("Intr Int Humano-Computador" perde para "Introdução à Interação..."), a mais
 * comum, com acentos e, por último, a mais longa.
 */
export function bestName(variants) {
  const all = [...variants.keys()];
  // Abreviada: tem uma palavra ("intr") que outra grafia não usa e que começa uma palavra maior dela ("introducao").
  const abbreviated = (v) =>
    words(v).some(
      (w) => w.length >= 2 && !ROMAN.test(w) && all.some((o) => !words(o).includes(w) && words(o).some((x) => x.length > w.length && x.startsWith(w))),
    )
      ? 1
      : 0;
  const accents = (s) => s.normalize("NFD").length - s.length;
  const allCaps = (s) => (s === s.toUpperCase() ? 1 : 0);
  const best = [...variants.entries()].sort(
    ([a, na], [b, nb]) =>
      allCaps(a) - allCaps(b) || abbreviated(a) - abbreviated(b) || nb - na || accents(b) - accents(a) || b.length - a.length,
  )[0][0];
  return tidyName(best);
}

/** Divide uma linha de CSV respeitando aspas ("a; b" é um campo só). */
function splitLine(line, sep) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && quoted && line[i + 1] === '"') {
      cur += '"';
      i++;
    } else if (ch === '"') {
      quoted = !quoted;
    } else if (ch === sep && !quoted) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map(clean);
}

function parseText(text) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const first = lines[0];
  const sep = first.includes("\t") ? "\t" : (first.match(/;/g) ?? []).length >= (first.match(/,/g) ?? []).length ? ";" : ",";
  const head = splitLine(first, sep).map(fold);
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const iCode = col("codigo", "code", "cod", "codigo da disciplina");
  const iName = col("nome", "name", "disciplina", "nome da disciplina");
  const iDept = col("departamento", "dept", "depto");
  const iCourse = col("curso", "course");
  const iPeriod = col("periodo", "period");
  const iKind = col("tipo", "kind");
  const hasHeader = iCode >= 0 && iName >= 0;
  const at = (f, i) => (i >= 0 ? f[i] : "");

  return (hasHeader ? lines.slice(1) : lines).map((line) => {
    const f = splitLine(line, sep);
    if (hasHeader) return { code: f[iCode], name: f[iName], dept: at(f, iDept), course: at(f, iCourse), period: at(f, iPeriod), kind: at(f, iKind) };
    const i = f.findIndex((x) => CODE_RE.test(x.replace(/\s+/g, "").toUpperCase()));
    return i < 0 ? { code: "", name: line } : { code: f[i], name: f[i + 1] ?? "" };
  });
}

function parse(file) {
  const text = readFileSync(file, "utf8");
  if (/\.json$/i.test(file)) {
    return JSON.parse(text).map((o) => ({
      code: o.code ?? o.codigo,
      name: o.name ?? o.nome,
      dept: o.dept ?? o.departamento,
      course: o.course ?? o.curso,
      period: o.period ?? o.periodo,
    }));
  }
  return parseText(text);
}

const sql = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** Monta o SQL a partir das linhas lidas. Exportado para os testes. */
export function buildMigration(records, source) {
  const names = new Map(); // código -> (grafia -> vezes)
  const depts = new Map();
  const curricula = new Map(); // curso -> (código -> período)
  let skipped = 0;

  for (const r of records) {
    // Blocos de optativas (tipo "grupo") não são disciplinas: vão para o fluxograma (gerar-fluxogramas.mjs).
    if (clean(r.kind) === "grupo") continue;
    const code = clean(r.code).replace(/\s+/g, "").toUpperCase();
    // "Humano- Computador" (quebra de linha no meio da palavra composta) vira "Humano-Computador".
    const name = clean(r.name).replace(/(\p{L})- (\p{L})/gu, "$1-$2").slice(0, 120);
    if (!CODE_RE.test(code) || name.length < 3) {
      skipped++;
      continue;
    }
    const variants = names.get(code) ?? new Map();
    variants.set(name, (variants.get(name) ?? 0) + 1);
    names.set(code, variants);
    if (clean(r.dept)) depts.set(code, clean(r.dept));

    const course = clean(r.course);
    const period = Number(clean(r.period));
    if (course && Number.isInteger(period) && period >= 1 && period <= 12) {
      const cur = curricula.get(course) ?? new Map();
      if (!cur.has(code)) cur.set(code, period);
      curricula.set(course, cur);
    }
  }

  const list = [...names.keys()].sort().map((code) => ({ code, name: bestName(names.get(code)), dept: depts.get(code) ?? deptOf(code) }));
  const chunks = [];
  for (let i = 0; i < list.length; i += CHUNK) {
    const values = list.slice(i, i + CHUNK).map((r) => `  (${sql(r.code)}, ${sql(r.name)}, ${sql(r.dept)})`).join(",\n");
    chunks.push(`insert into public.subjects (code, name, dept) values
${values}
on conflict (code) do update
  set name = case when public.subjects.dept = 'Outras' then excluded.name else public.subjects.name end,
      dept = case when public.subjects.dept = 'Outras' then excluded.dept else public.subjects.dept end;`);
  }

  const courses = [...curricula.keys()].sort((a, b) => a.localeCompare(b));
  const curriculumSql = courses.map((course) => {
    const entries = [...curricula.get(course)].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
    const codes = entries.map(([c]) => sql(c)).join(", ");
    const values = entries.map(([c, p]) => `  (${sql(course)}, ${sql(c)}, ${p})`).join(",\n");
    return `-- ${course}: ${entries.length} disciplinas
delete from public.course_subjects where course = ${sql(course)} and subject_code not in (${codes});
insert into public.course_subjects (course, subject_code, period) values
${values}
on conflict (course, subject_code) do update set period = excluded.period;`;
  });

  const perDept = {};
  for (const r of list) perDept[r.dept] = (perDept[r.dept] ?? 0) + 1;

  const text = `-- 0019: catálogo de disciplinas da PUC (${list.length} disciplinas${courses.length ? `, currículo de ${courses.length} cursos` : ""}).
-- Gerado por scripts/importar-disciplinas.mjs a partir de "${source}". Não edite à mão:
-- corrija o arquivo de origem (ou src/lib/departamentos.json) e gere de novo.
-- Pode rodar mais de uma vez. Disciplina que já existe só muda (nome e departamento) se ainda está em
-- "Outras" (criada por um usuário ao publicar). Nenhuma disciplina é apagada.

-- ========== Disciplinas ==========
${chunks.join("\n\n")}
${
  courses.length
    ? `
-- ========== Currículo dos cursos ==========
-- Período recomendado de cada disciplina no currículo atual do curso (usado no cadastro para
-- sugerir "Minhas disciplinas" e as "Já cursadas"). Substitui o currículo de cada curso listado.
${curriculumSql.join("\n\n")}
`
    : ""
}`;
  return { text, list, courses, curricula, perDept, skipped };
}

function main() {
  const [input, output = join(root, "src/lib/supabase/migrations/0019_todas_disciplinas.sql")] = process.argv.slice(2);
  if (!input) {
    console.error("Uso: node scripts/importar-disciplinas.mjs <arquivo.csv|.tsv|.json> [saida.sql]");
    process.exit(1);
  }
  const { text, list, courses, curricula, perDept, skipped } = buildMigration(parse(input), input.split(/[\\/]/).pop());
  if (!list.length) {
    console.error("Nenhuma disciplina válida no arquivo (código no formato ABC1234 e nome com 3+ letras).");
    process.exit(1);
  }
  writeFileSync(output, text);
  console.log(`${list.length} disciplinas, ${courses.length} cursos -> ${output}`);
  for (const [d, n] of Object.entries(perDept).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${d}`);
  for (const c of courses) console.log(`  currículo: ${c} (${curricula.get(c).size})`);
  if (skipped) console.warn(`${skipped} linhas ignoradas (sem código ABC1234 ou sem nome).`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
