#!/usr/bin/env node
/**
 * Gera a migração SQL com o catálogo de disciplinas da PUC a partir de um arquivo exportado
 * (CSV, TSV ou JSON). Uso:
 *
 *   node scripts/importar-disciplinas.mjs disciplinas.csv [saida.sql]
 *
 * Entrada:
 *   - CSV/TSV (separador , ; ou tab), com ou sem cabeçalho. Em cada linha, o código é o campo no
 *     formato ABC1234 e o nome é o campo seguinte. Com cabeçalho, as colunas "código"/"codigo"/
 *     "code", "nome"/"name" e (opcional) "departamento"/"dept" são usadas pelo nome.
 *   - JSON: lista de objetos { code|codigo, name|nome, dept|departamento? }.
 *
 * O departamento vem da coluna, se houver; senão, do prefixo do código (src/lib/departamentos.json).
 * Saída padrão: src/lib/supabase/migrations/0019_todas_disciplinas.sql.
 *
 * A migração pode rodar mais de uma vez: disciplina que já existe recebe o nome oficial, e o
 * departamento só muda se ela ainda está em "Outras" (as que já foram organizadas não mudam).
 * Nenhuma disciplina é apagada.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEPTS = JSON.parse(readFileSync(join(root, "src/lib/departamentos.json"), "utf8"));
const CODE_RE = /^[A-Z]{3}[0-9]{4}$/;
const CHUNK = 500;

const [input, output = join(root, "src/lib/supabase/migrations/0019_todas_disciplinas.sql")] = process.argv.slice(2);
if (!input) {
  console.error("Uso: node scripts/importar-disciplinas.mjs <arquivo.csv|.tsv|.json> [saida.sql]");
  process.exit(1);
}

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const deptOf = (code) => DEPTS[code.slice(0, 3)] ?? "Outras";

/** Divide uma linha de CSV respeitando aspas ("a, b" é um campo só). */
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
  const iCode = col("codigo", "code", "cod", "cod. disciplina", "codigo da disciplina");
  const iName = col("nome", "name", "disciplina", "nome da disciplina");
  const iDept = col("departamento", "dept", "depto");
  const hasHeader = iCode >= 0 && iName >= 0;

  return (hasHeader ? lines.slice(1) : lines).map((line) => {
    const f = splitLine(line, sep);
    if (hasHeader) return { code: f[iCode], name: f[iName], dept: iDept >= 0 ? f[iDept] : "" };
    // Sem cabeçalho: o primeiro campo no formato ABC1234 é o código e o seguinte, o nome.
    const i = f.findIndex((x) => CODE_RE.test(x.replace(/\s+/g, "").toUpperCase()));
    return i < 0 ? { code: "", name: line } : { code: f[i], name: f[i + 1] ?? "" };
  });
}

function parse(file) {
  const text = readFileSync(file, "utf8");
  if (/\.json$/i.test(file)) {
    return JSON.parse(text).map((o) => ({ code: o.code ?? o.codigo, name: o.name ?? o.nome, dept: o.dept ?? o.departamento }));
  }
  return parseText(text);
}

const rows = new Map();
const skipped = [];
for (const r of parse(input)) {
  const code = clean(r.code).replace(/\s+/g, "").toUpperCase();
  const name = clean(r.name).slice(0, 120);
  if (!CODE_RE.test(code) || name.length < 3) {
    skipped.push(r);
    continue;
  }
  if (rows.has(code)) {
    if (rows.get(code).name !== name) console.warn(`aviso: ${code} aparece com nomes diferentes; ficou "${rows.get(code).name}"`);
    continue;
  }
  rows.set(code, { code, name, dept: clean(r.dept) || deptOf(code) });
}

const list = [...rows.values()].sort((a, b) => a.code.localeCompare(b.code));
if (!list.length) {
  console.error("Nenhuma disciplina válida no arquivo (código no formato ABC1234 e nome com 3+ letras).");
  process.exit(1);
}

const sql = (s) => `'${s.replace(/'/g, "''")}'`;
const chunks = [];
for (let i = 0; i < list.length; i += CHUNK) {
  const values = list.slice(i, i + CHUNK).map((r) => `  (${sql(r.code)}, ${sql(r.name)}, ${sql(r.dept)})`).join(",\n");
  chunks.push(`insert into public.subjects (code, name, dept) values
${values}
on conflict (code) do update
  set name = excluded.name,
      dept = case when public.subjects.dept = 'Outras' then excluded.dept else public.subjects.dept end;`);
}

const perDept = {};
for (const r of list) perDept[r.dept] = (perDept[r.dept] ?? 0) + 1;

writeFileSync(
  output,
  `-- 0019: catálogo completo de disciplinas da PUC (${list.length} disciplinas).
-- Gerado por scripts/importar-disciplinas.mjs a partir de "${input.split(/[\\/]/).pop()}". Não edite à mão:
-- corrija o arquivo de origem (ou src/lib/departamentos.json) e gere de novo.
-- Pode rodar mais de uma vez: disciplina que já existe recebe o nome oficial; o departamento só
-- muda se ela ainda está em "Outras". Nenhuma disciplina é apagada.

${chunks.join("\n\n")}
`,
);

console.log(`${list.length} disciplinas -> ${output}`);
for (const [d, n] of Object.entries(perDept).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${d}`);
if (skipped.length) console.warn(`${skipped.length} linhas ignoradas (sem código ABC1234 ou sem nome).`);
