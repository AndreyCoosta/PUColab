import { describe, expect, it } from "vitest";
import { parseRefs, plainRefs, refToken } from "@/lib/refs";

const ID = "0f1e2d3c-4b5a-4968-8776-655443322110";

describe("referências a publicações", () => {
  it("monta a referência sem caracteres que quebrariam a marcação", () => {
    expect(refToken({ kind: "post", id: ID, title: "Dúvida | listas [ED]\nfim" })).toBe(`[[post:${ID}|Dúvida listas [ED fim]]`);
  });
  it("separa texto e referências, na ordem", () => {
    const parts = parseRefs(`Veja [[material:${ID}|Resumo de pilhas]] e responda.`);
    expect(parts).toEqual([{ text: "Veja " }, { ref: { kind: "material", id: ID, title: "Resumo de pilhas" } }, { text: " e responda." }]);
  });
  it("texto sem referência fica inteiro; marcação inválida não vira link", () => {
    expect(parseRefs("só texto")).toEqual([{ text: "só texto" }]);
    expect(parseRefs("[[post:123|x]]")).toEqual([{ text: "[[post:123|x]]" }]);
  });
  it("no resumo, a referência vira só o título", () => {
    expect(plainRefs(`Veja [[post:${ID}|P1 de 2025]]!`)).toBe("Veja P1 de 2025!");
  });
});
