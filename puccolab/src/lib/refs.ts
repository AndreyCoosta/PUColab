import type { Item } from "@/lib/types";

/**
 * Referência a outra publicação dentro da descrição: [[post:<id>|Título]] ou [[material:<id>|Título]].
 * O título vai junto para o texto continuar legível em qualquer lugar (e se a publicação sumir).
 */
const REF = /\[\[(post|material):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\|([^\]|\n]{1,120})\]\]/gi;

export type TextPart = { text: string } | { ref: { kind: Item["kind"]; id: string; title: string } };

/** Texto que entra na descrição ao referenciar `item`. */
export function refToken(item: Pick<Item, "kind" | "id" | "title">) {
  const title = item.title.replace(/[\]|\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Publicação";
  return `[[${item.kind}:${item.id}|${title}]]`;
}

/** Separa o texto em pedaços de texto comum e referências. */
export function parseRefs(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(REF)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ ref: { kind: m[1].toLowerCase() as Item["kind"], id: m[2].toLowerCase(), title: m[3].trim() } });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** O texto sem a marcação: cada referência vira só o título (resumo nos cartões). */
export function plainRefs(text: string) {
  return text.replace(REF, (_, _k, _id, title: string) => title.trim());
}
