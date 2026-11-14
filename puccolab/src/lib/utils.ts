import { DEPT_ORDER } from "@/lib/data";
import type { Comment, Item, Subject } from "@/lib/types";

export type FeedFilter = "all" | "materials" | "posts" | "saved";
export type FeedSort = "hot" | "new" | "top";

export function slug(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "-");
}

/** Texto para comparação: sem acentos, minúsculo e sem espaços nas pontas. */
export function fold(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/**
 * Disciplinas que combinam com o texto da busca, como as comunidades na busca do Reddit:
 * primeiro as que começam pelo código digitado, depois as que têm o texto no código
 * ou no nome. Ignora acentos, maiúsculas e espaços no código ("inf 1010").
 */
export function matchSubjects(list: Subject[], query: string, limit = 6) {
  const q = fold(query);
  if (!q) return [];
  const qCode = q.replace(/\s+/g, "");
  const rank = (s: Subject) => {
    const code = s.code.toLowerCase();
    if (code === qCode) return 0;
    if (code.startsWith(qCode)) return 1;
    if (fold(s.name).startsWith(q)) return 2;
    if (code.includes(qCode) || fold(s.name).includes(q)) return 3;
    return -1;
  };
  return list
    .map((s) => ({ s, r: rank(s) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.s.code.localeCompare(b.s.code))
    .slice(0, limit)
    .map((x) => x.s);
}

/** A disciplina cujo código é exatamente o texto digitado ("inf1010", "INF 1010"). */
export function exactSubject(list: Subject[], query: string) {
  const q = query.replace(/\s+/g, "").toUpperCase();
  return list.find((s) => s.code === q);
}

export function timeAgo(dateStr: string) {
  const diffMs = Math.max(0, Date.now() - new Date(dateStr).getTime());
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "agora mesmo";
  if (min < 60) return `há ${min} ${min === 1 ? "minuto" : "minutos"}`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `há ${hr} ${hr === 1 ? "hora" : "horas"}`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `há ${day} ${day === 1 ? "dia" : "dias"}`;
  const mon = Math.floor(day / 30);
  return `há ${mon} ${mon === 1 ? "mês" : "meses"}`;
}

export function groupByDept(list: Subject[]) {
  const depts: Record<string, Subject[]> = {};
  list.forEach((s) => {
    (depts[s.dept] ??= []).push(s);
  });
  const order = [
    ...DEPT_ORDER.filter((d) => depts[d]),
    ...Object.keys(depts).filter((d) => !DEPT_ORDER.includes(d)),
  ];
  return { depts, order };
}

/**
 * Destino seguro para redirecionar depois do login: só caminhos deste site.
 * Resolve o caminho numa origem fictícia e confere que ela não mudou, o que barra
 * "//site.com" e "/\site.com" (o navegador trata a barra invertida como barra).
 */
export function safeNext(next: string | null | undefined) {
  if (!next?.startsWith("/")) return "/";
  try {
    const url = new URL(next, "http://x");
    return url.origin === "http://x" ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

export function itemHref(item: Item) {
  return `/${item.kind}/${item.id}`;
}

export function filterAndSort(
  list: Item[],
  opts: { query: string; filter: FeedFilter; sort: FeedSort; savedIds: string[] }
) {
  let out = list;
  const q = opts.query.trim().toLowerCase();
  if (q) {
    out = out.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.subjectCode.toLowerCase().includes(q) ||
        i.subjectName.toLowerCase().includes(q) ||
        i.author.toLowerCase().includes(q)
    );
  }
  if (opts.filter === "materials") out = out.filter((i) => i.kind === "material");
  else if (opts.filter === "posts") out = out.filter((i) => i.kind === "post");
  else if (opts.filter === "saved") out = out.filter((i) => opts.savedIds.includes(i.id));

  out = [...out];
  if (opts.sort === "new") {
    out.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  } else if (opts.sort === "top") {
    out.sort((a, b) => b.score - a.score);
  } else {
    const now = Date.now();
    const hot = (it: Item) =>
      it.score / Math.pow((now - new Date(it.date).getTime()) / 3600000 + 2, 1.3);
    out.sort((a, b) => hot(b) - hot(a));
  }
  return out;
}

/**
 * Classes de cor das etiquetas (tipo de material / categoria do fórum), para identificar
 * o tipo de relance. São 9 tipos para 5 cores, então algumas se repetem entre material e fórum.
 */
const TAG_COLORS: Record<string, string> = {
  // materiais
  resumo: "bg-blue-mist text-blue-deep",
  "prova-antiga": "bg-red-mist text-red-deep",
  "lista-de-exercicios": "bg-green-mist text-green-deep",
  slides: "bg-purple-mist text-purple-deep",
  anotacoes: "bg-gold-mist text-gold-deep",
  // fóruns
  duvida: "bg-gold-mist text-gold-deep",
  discussao: "bg-blue-mist text-blue-deep",
  aviso: "bg-red-mist text-red-deep",
  recurso: "bg-green-mist text-green-deep",
};

export function tagColor(label: string) {
  return TAG_COLORS[slug(label)] ?? "bg-paper text-stone";
}

/**
 * Ordem dos comentários: mais votados primeiro; no empate, o mais antigo primeiro
 * (assim a conversa sem votos continua na ordem em que aconteceu).
 */
export function rankComments(list: Comment[]) {
  return [...list].sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
}

/** Pontos de honra curtos: 980, "1,2 mil", "15 mil". */
export function formatPoints(n: number) {
  if (n < 1000) return String(n);
  const mil = n / 1000;
  return `${mil < 10 ? (Math.floor(mil * 10) / 10).toString().replace(".", ",") : Math.floor(mil)} mil`;
}
