#!/usr/bin/env node
/**
 * Baixa as ementas das disciplinas da PUC-Rio (puc-rio.br/ferramentas/ementas) e grava cada uma,
 * já em UTF-8, numa pasta: <pasta>/<CODIGO>.html. Uso:
 *
 *   node scripts/baixar-ementas-puc.mjs <codigos.csv|codigos.txt> [pasta]
 *
 * A lista de códigos pode ser o CSV de baixar-disciplinas-puc.mjs (coluna "codigo") ou um arquivo
 * com um código por linha. Pasta padrão: ementas-puc/. Ementa que já está na pasta não é baixada de
 * novo (dá para interromper e continuar). Uma página por segundo, para não pesar no site.
 *
 * Depois, scripts/importar-disciplinas.mjs lê a pasta (--ementas) para os créditos e os
 * pré-requisitos.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const URL_EMENTA = "https://www.puc-rio.br/ferramentas/ementas/ementa.aspx?cd=";
const [list, dir = "ementas-puc"] = process.argv.slice(2);
if (!list) {
  console.error("Uso: node scripts/baixar-ementas-puc.mjs <codigos.csv|codigos.txt> [pasta]");
  process.exit(1);
}

const codes = [...new Set(readFileSync(list, "utf8").match(/\b[A-Z]{3}[0-9]{4}\b/g) ?? [])].sort();
mkdirSync(dir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let fetched = 0;
let failed = 0;
for (const [i, code] of codes.entries()) {
  const file = join(dir, `${code}.html`);
  if (existsSync(file)) continue;
  try {
    const res = await fetch(URL_EMENTA + code);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // A página vem em ISO-8859-1.
    writeFileSync(file, new TextDecoder("latin1").decode(await res.arrayBuffer()));
    fetched++;
  } catch (e) {
    failed++;
    console.warn(`aviso: ${code}: ${e.message}`);
  }
  if ((i + 1) % 100 === 0) console.log(`${i + 1}/${codes.length}`);
  await sleep(1000);
}
console.log(`${codes.length} códigos: ${fetched} baixados agora, ${failed} com erro -> ${dir}/`);
