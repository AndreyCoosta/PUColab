import { describe, expect, it } from "vitest";
import { filterEvents, occurrences, parseLocal } from "@/lib/calendar";
import type { CalendarEvent } from "@/lib/types";

const ev = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: "e", subjectCode: null, dept: null, kind: "prova", title: "x", startsAt: new Date(2026, 0, 31, 14, 0).toISOString(),
  endsAt: new Date(2026, 0, 31, 16, 0).toISOString(), allDay: false, recurrence: "none", recurrenceUntil: null,
  location: null, description: null, meetingUrl: null, color: null, createdBy: "u", ...over,
});
const days = (os: { start: Date }[]) => os.map((o) => `${o.start.getMonth() + 1}/${o.start.getDate()}`);
const year = [new Date(2026, 0, 1), new Date(2027, 0, 1)] as const;

describe("occurrences", () => {
  it("evento simples: uma ocorrência, só se tocar o intervalo", () => {
    expect(occurrences(ev({}), ...year)).toHaveLength(1);
    expect(occurrences(ev({}), new Date(2026, 1, 1), new Date(2026, 2, 1))).toHaveLength(0);
  });
  it("mensal no dia 31 pula os meses sem dia 31", () => {
    expect(days(occurrences(ev({ recurrence: "monthly" }), new Date(2026, 0, 1), new Date(2026, 5, 1)))).toEqual(["1/31", "3/31", "5/31"]);
  });
  it("semanal respeita a data de término", () => {
    expect(days(occurrences(ev({ recurrence: "weekly", recurrenceUntil: "2026-02-14" }), ...year))).toEqual(["1/31", "2/7", "2/14"]);
  });
  it("dias úteis pula sábado e domingo", () => {
    // 31/01/2026 é sábado
    expect(days(occurrences(ev({ recurrence: "weekdays", recurrenceUntil: "2026-02-04" }), ...year))).toEqual(["2/2", "2/3", "2/4"]);
  });
  it("evento de vários dias aparece se só o fim cai no intervalo", () => {
    const e = ev({ allDay: true, startsAt: new Date(2026, 0, 30).toISOString(), endsAt: new Date(2026, 1, 3).toISOString() });
    expect(occurrences(e, new Date(2026, 1, 2), new Date(2026, 1, 3))).toHaveLength(1);
  });
});

describe("parseLocal", () => {
  it("recusa data inexistente e hora inválida", () => {
    expect(parseLocal("2026-02-30")).toBeNull();
    expect(parseLocal("2026-02-10", "24:00")).toBeNull();
    expect(parseLocal("2026-02-10", "09:30")?.getHours()).toBe(9);
  });
});

describe("filterEvents", () => {
  const list = [
    ev({ id: "p1", kind: "prova", subjectCode: "INF1010" }),
    ev({ id: "p2", kind: "prova", subjectCode: "MAT1153" }),
    ev({ id: "e1", kind: "entrega", subjectCode: "INF1010" }),
    ev({ id: "m1", kind: "monitoria", subjectCode: "INF1010" }),
    ev({ id: "a1", kind: "aula", dept: "Informática" }),
    ev({ id: "a2", kind: "aula", dept: "Direito" }),
  ];
  const ids = (l: { id: string }[]) => l.map((e) => e.id);
  it("Minhas matérias: provas e entregas das disciplinas que cursa e atividades do departamento do curso", () => {
    expect(ids(filterEvents(list, "mine", ["INF1010"], "Informática"))).toEqual(["p1", "e1", "a1"]);
  });
  it("sem departamento conhecido, nenhuma atividade entra em Minhas matérias", () => {
    expect(ids(filterEvents(list, "mine", ["INF1010"], null))).toEqual(["p1", "e1"]);
  });
  it("Atividades complementares: as de todos os departamentos; Tudo: tudo", () => {
    expect(ids(filterEvents(list, "activities", [], null))).toEqual(["a1", "a2"]);
    expect(filterEvents(list, "all", [], null)).toHaveLength(6);
  });
});
