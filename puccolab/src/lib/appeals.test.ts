import { describe, expect, it } from "vitest";
import { appealMessageError, decisionLabel, sameDecision } from "@/lib/appeals";

describe("appealMessageError", () => {
  it("pede pelo menos 10 caracteres (sem contar espaços nas pontas)", () => {
    expect(appealMessageError("   curto   ")).toMatch(/pelo menos 10/);
    expect(appealMessageError("Foi um engano.")).toBeNull();
  });
  it("limita a 2000 caracteres", () => {
    expect(appealMessageError("a".repeat(2001))).toMatch(/no máximo 2000/);
    expect(appealMessageError("a".repeat(2000))).toBeNull();
  });
});

describe("decisionLabel", () => {
  it("nomeia cada decisão", () => {
    expect(decisionLabel("item", "removed")).toBe("Remoção de publicação");
    expect(decisionLabel("item", "suspended")).toBe("Suspensão de publicação");
    expect(decisionLabel("comment", "removed")).toBe("Remoção de comentário");
    expect(decisionLabel("sanction", "ban")).toBe("Banimento da conta");
    expect(decisionLabel("sanction", "suspension")).toBe("Suspensão da conta");
  });
});

describe("sameDecision", () => {
  it("compara o instante, não o texto (o banco e o site formatam diferente)", () => {
    expect(sameDecision("2026-11-14T12:00:00.123+00:00", "2026-11-14T12:00:00.123Z")).toBe(true);
    expect(sameDecision("2026-11-14T12:00:00Z", "2026-11-14T12:00:01Z")).toBe(false);
  });
});
