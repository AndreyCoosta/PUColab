#!/usr/bin/env node
/**
 * Baixa as periodizações dos cursos de graduação da PUC-Rio (puc-rio.br/ensinopesq/ccg/cursos.html)
 * e grava um CSV com as disciplinas: codigo;nome;curso;periodo;creditos;tipo. Uso:
 *
 *   node scripts/baixar-disciplinas-puc.mjs [saida.csv]
 *
 * Depois, gere a migração com scripts/importar-disciplinas.mjs passando esse CSV.
 *
 * - Lê todas as tabelas de cada página (currículo atual, currículos antigos e listas de
 *   optativas), então o CSV tem todas as disciplinas citadas, não só as obrigatórias.
 * - Grupos de optativas/eletivas (código com 0 depois das letras, ex.: INF0400, ELL0900) não são
 *   disciplinas: entram só as linhas do currículo atual, com tipo "grupo" (são os blocos de
 *   optativas do fluxograma). As disciplinas têm tipo "disciplina".
 * - "curso" e "periodo" vêm só da tabela do currículo atual de cada curso (CURSOS abaixo); as
 *   outras linhas saem com curso vazio e servem só para o catálogo.
 * - Uma página por segundo, para não pesar no site.
 * - Medicina e Nutrição (cursos novos) não publicam os códigos das disciplinas e ficam de fora.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://www.puc-rio.br/ensinopesq/ccg/";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const output = process.argv[2] ?? join(root, "disciplinas-puc.csv");

/**
 * Página de cada curso, o nome do curso no PUColab (o mesmo de src/lib/courses.ts) e qual tabela
 * da página é o currículo atual (0 = a primeira). Curso null: página usada só para o catálogo.
 * Quando há variações (bacharelado/licenciatura, ênfases, diurno/noturno), vale a primeira.
 */
const PAGES = [
  ["administracao.html", "Administração", 0],
  ["arquitetura.html", "Arquitetura e Urbanismo", 0],
  ["artes_cenicas.html", "Artes Cênicas", 0],
  ["ciencia_computacao.html", "Ciência da Computação", 0],
  ["ciencias_biologicas_bacharelado.html", "Ciências Biológicas", 0],
  ["ciencias_biologicas_licenciatura.html", null],
  ["ciencias_sociais_bacharelado.html", "Ciências Sociais", 0],
  ["ciencias_sociais_licenciatura.html", null],
  ["comunicacao_cinema.html", null],
  ["comunicacao_jornalismo.html", null],
  ["comunicacao_jornalismo2.html", "Jornalismo", 0],
  ["comunicacao_publicidade.html", null],
  ["design.html", "Design", 0],
  ["direito.html", "Direito", 0],
  ["economia.html", "Ciências Econômicas", 0],
  ["eng_ambiental.html", "Engenharia Ambiental", 0],
  ["eng_automacao.html", "Engenharia de Controle e Automação", 0],
  ["eng_civil.html", "Engenharia Civil", 0],
  ["eng_computacao.html", "Engenharia de Computação", 0],
  ["eng_eletrica.html", "Engenharia Elétrica", 0],
  ["eng_mecanica.html", "Engenharia Mecânica", 0],
  ["eng_nanotecnologia.html", "Engenharia de Materiais", 0],
  ["eng_petroleo.html", "Engenharia de Petróleo", 0],
  ["eng_producao.html", "Engenharia de Produção", 0],
  ["eng_quimica.html", "Engenharia Química", 0],
  ["engenharia.html", null],
  ["estudos_de_midia.html", "Cinema", 0],
  ["farmacia", "Farmácia", 0],
  ["filosofia_bacharelado.html", "Filosofia", 0],
  ["filosofia_licenciatura.html", null],
  ["fisica.html", "Física", 0],
  ["geografia_bacharelado.html", "Geografia", 0],
  ["geografia_licenciatura.html", null],
  ["historia_bacharelado.html", "História", 0],
  ["historia_licenciatura.html", null],
  ["inteligencia-artificial", "Inteligência Artificial", 0],
  ["letras_port-ing.html", "Letras", 1],
  ["letras_port-lit.html", null],
  ["letras_prod-texto.html", null],
  ["letras_traducao.html", null],
  ["matematica.html", "Matemática", 0],
  ["matematica-aplicada/", "Matemática Aplicada e Computacional", 0],
  ["neurociencias.html", "Neurociências", 0],
  ["pedagogia.html", "Pedagogia", 0],
  ["psicologia.html", "Psicologia", 0],
  ["quimica.html", "Química", 0],
  ["rel_internacionais.html", "Relações Internacionais", 0],
  ["servico_social.html", "Serviço Social", 0],
  ["sistemas_informacao.html", "Sistemas de Informação", 0],
  ["sustentabilidade", "Sustentabilidade", 0],
  ["teologia.html", "Teologia", 0],
];

const ENTITIES = { nbsp: " ", ordm: "º", ndash: "–", amp: "&", middot: "·", rdquo: "”", ldquo: "“", quot: '"', uuml: "ü", rsquo: "’", lsquo: "‘", deg: "°" };
const decode = (s) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&([a-zA-Z]+);/g, (_, e) => ENTITIES[e] ?? " ");
const text = (html) => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const CODE_RE = /^[A-Z]{3}[1-9][0-9]{3}$/; // disciplina; com 0 no 4º caractere é grupo de optativas

/** Linhas de disciplina de cada tabela da página, com o período da linha "Nº PERÍODO"/"Nº CICLO" acima. */
export function parsePage(html) {
  const tables = [];
  for (const table of html.match(/<table[\s\S]*?<\/table>/gi) ?? []) {
    const rows = [];
    let period = null;
    for (const tr of table.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
      const cells = (tr.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) ?? []).map(text);
      // "3º PERÍODO", "3° PERÍODO" (com grau), "9º PERÍODO ao 10º PERÍODO" (vale o primeiro), "2º CICLO".
      const line = cells.join(" ");
      const heading = line.match(/^(\d{1,2})\s*[º°ª]?\s*(PER[IÍ]ODO|CICLO)/i);
      if (heading) {
        period = Number(heading[1]);
        continue;
      }
      // "PERÍODO LETIVO INDETERMINADO", "Período indeterminado", "PERÍODO LETIVO": daqui em diante, sem período.
      if (cells.length === 1 && /^PER[IÍ]ODO( LETIVO)?( INDETERMINADO)?$/i.test(line)) {
        period = null;
        continue;
      }
      const code = (cells[0] ?? "").replace(/\s+/g, "").toUpperCase();
      const credits = Number((cells[2] ?? "").match(/^\d+/)?.[0]) || null;
      if (/^[A-Z]{3}[0-9]{4}$/.test(code) && cells[1]) rows.push({ code, name: cells[1], period, credits });
    }
    if (rows.length) tables.push(rows);
  }
  return tables;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const csv = (v) => (/[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

async function main() {
  const out = [["codigo", "nome", "curso", "periodo", "creditos", "tipo"]];
  for (const [page, course, current] of PAGES) {
    const res = await fetch(BASE + page);
    if (!res.ok) {
      console.warn(`aviso: ${page} respondeu ${res.status}; pulando`);
      continue;
    }
    const tables = parsePage(await res.text());
    let disciplines = 0;
    tables.forEach((rows, i) => {
      const isCurriculum = course && i === current;
      const seen = new Set();
      for (const r of rows) {
        const inPeriod = isCurriculum && r.period && r.period <= 12;
        if (!CODE_RE.test(r.code)) {
          // Bloco de optativas: só do currículo atual; pode repetir em vários períodos, ou ficar sem
          // período ("período indeterminado", ex.: Atividades Complementares).
          if (isCurriculum && (inPeriod || r.period === null)) out.push([r.code, r.name, course, r.period ?? "", r.credits ?? "", "grupo"]);
          continue;
        }
        disciplines++;
        // No currículo, cada disciplina entra uma vez, no primeiro período em que aparece.
        if (inPeriod && !seen.has(r.code)) {
          seen.add(r.code);
          out.push([r.code, r.name, course, r.period, r.credits ?? "", "disciplina"]);
        } else {
          out.push([r.code, r.name, "", "", r.credits ?? "", "disciplina"]);
        }
      }
    });
    if (course && !tables[current]) console.warn(`aviso: ${page} não tem a tabela ${current} (currículo de ${course})`);
    console.log(`${page.padEnd(40)} ${String(tables.length).padStart(2)} tabelas, ${disciplines} linhas`);
    await sleep(1000);
  }
  writeFileSync(output, out.map((r) => r.map(csv).join(";")).join("\n") + "\n");
  console.log(`\n${out.length - 1} linhas -> ${output}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
