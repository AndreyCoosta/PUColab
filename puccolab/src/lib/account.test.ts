import { describe, expect, it } from "vitest";
import { blockedMessage, formatRemaining, isActive, remaining, reporterBadge, suspensionEnd, type AccountStatus } from "./account";

const NOW = Date.parse("2026-11-13T12:00:00Z");
const base = { id: "s1", reasons: [], note: "Teste de punição", starts_at: "2026-11-13T10:00:00Z", target_title: null };
const suspended: AccountStatus = { ...base, kind: "suspension", ends_at: "2026-11-15T12:00:00Z" };
const expired: AccountStatus = { ...base, kind: "suspension", ends_at: "2026-11-13T11:59:59Z" };
const banned: AccountStatus = { ...base, kind: "ban", ends_at: null };

describe("isActive", () => {
  it("conta sem punição não está restrita", () => expect(isActive(null, NOW)).toBe(false));
  it("suspensão vale até o prazo", () => {
    expect(isActive(suspended, NOW)).toBe(true);
    expect(isActive(expired, NOW)).toBe(false);
  });
  it("banimento não tem prazo", () => expect(isActive(banned, NOW)).toBe(true));
});

describe("blockedMessage", () => {
  it("suspenso só pode votar", () => {
    expect(blockedMessage(suspended, "vote", NOW)).toBeNull();
    for (const a of ["publish", "comment", "report"] as const) expect(blockedMessage(suspended, a, NOW)).toMatch(/suspensa até/);
  });
  it("banido não faz nada além de ver e baixar", () => {
    for (const a of ["publish", "comment", "report", "vote"] as const) expect(blockedMessage(banned, a, NOW)).toMatch(/banida/);
  });
  it("suspensão vencida libera tudo", () => {
    expect(blockedMessage(expired, "publish", NOW)).toBeNull();
    expect(blockedMessage(null, "comment", NOW)).toBeNull();
  });
});

describe("temporizador", () => {
  it("conta dias, horas, minutos e segundos", () => {
    expect(remaining("2026-11-15T15:04:05Z", NOW)).toEqual({ days: 2, hours: 3, minutes: 4, seconds: 5, done: false });
    expect(formatRemaining("2026-11-15T15:04:05Z", NOW)).toBe("2d 03h 04min 05s");
  });
  it("sem dias, mostra só o relógio", () => expect(formatRemaining("2026-11-13T12:10:00Z", NOW)).toBe("00h 10min 00s"));
  it("não fica negativo depois do prazo", () => expect(remaining("2026-11-13T11:00:00Z", NOW)).toMatchObject({ days: 0, seconds: 0, done: true }));
  it("suspensionEnd soma os dias", () => expect(suspensionEnd(3, NOW)).toBe("2026-11-16T12:00:00.000Z"));
});

describe("reporterBadge", () => {
  it("precisa de 3 denúncias decididas", () => expect(reporterBadge(2, 0)).toBe("new"));
  it("70% ou mais confirmadas: confiável", () => expect(reporterBadge(8, 2)).toBe("trusted"));
  it("30% ou menos: muitas improcedentes", () => expect(reporterBadge(1, 4)).toBe("unreliable"));
  it("no meio: neutro", () => expect(reporterBadge(1, 1 + 1)).toBe("neutral"));
});
