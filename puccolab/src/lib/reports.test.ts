import { describe, expect, it } from "vitest";
import { REPORT_DETAILS_MAX, REPORT_REASONS, reasonLabel, reportProblem } from "@/lib/reports";

describe("denúncias", () => {
  it("exige um motivo", () => {
    expect(reportProblem(null, "")).toMatch(/Escolha o motivo/);
    expect(reportProblem("spam", "")).toBeNull();
  });

  it("detalhes são opcionais, menos em “Outro motivo”", () => {
    expect(reportProblem("odio", "")).toBeNull();
    expect(reportProblem("outro", "   ")).toMatch(/Outro motivo/);
    expect(reportProblem("outro", "Perfil falso se passando por professor")).toBeNull();
  });

  it("limita o tamanho dos detalhes", () => {
    expect(reportProblem("spam", "a".repeat(REPORT_DETAILS_MAX + 1))).toMatch(/no máximo/);
  });

  it("tem os motivos esperados, com “Outro” por último, e nomes legíveis", () => {
    expect(REPORT_REASONS.at(-1)?.value).toBe("outro");
    expect(new Set(REPORT_REASONS.map((r) => r.value)).size).toBe(REPORT_REASONS.length);
    expect(reasonLabel("fraude_academica")).toBe("Fraude acadêmica");
    expect(reasonLabel("valor-desconhecido")).toBe("Outro motivo");
  });
});
