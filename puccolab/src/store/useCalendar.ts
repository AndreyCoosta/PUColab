"use client";

import { create } from "zustand";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/store/useStore";
import type { CalendarEvent, CalendarKind, EventColor, Recurrence } from "@/lib/types";

type Row = {
  id: string;
  subject_code: string | null;
  dept: string | null;
  kind: CalendarKind;
  title: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  recurrence: Recurrence;
  recurrence_until: string | null;
  location: string | null;
  description: string | null;
  meeting_url: string | null;
  color: EventColor | null;
  created_by: string;
};
const COLS =
  "id, subject_code, dept, kind, title, starts_at, ends_at, all_day, recurrence, recurrence_until, location, description, meeting_url, color, created_by";
const toEvent = (r: Row): CalendarEvent => ({
  id: r.id,
  subjectCode: r.subject_code,
  dept: r.dept ?? null,
  kind: r.kind,
  title: r.title,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  allDay: r.all_day ?? false,
  recurrence: r.recurrence ?? "none",
  recurrenceUntil: r.recurrence_until,
  location: r.location,
  description: r.description,
  meetingUrl: r.meeting_url,
  color: r.color,
  createdBy: r.created_by,
});
const byStart = (a: CalendarEvent, b: CalendarEvent) => a.startsAt.localeCompare(b.startsAt);

/** Campos que o formulário envia (criar ou editar). */
export type EventInput = Omit<CalendarEvent, "id" | "createdBy">;
const toRow = (e: EventInput) => ({
  subject_code: e.subjectCode,
  dept: e.dept,
  kind: e.kind,
  title: e.title,
  starts_at: e.startsAt,
  ends_at: e.endsAt,
  all_day: e.allDay,
  recurrence: e.recurrence,
  recurrence_until: e.recurrenceUntil,
  location: e.location,
  description: e.description,
  meeting_url: e.meetingUrl,
  color: e.color,
});
type Result = { ok: true } | { ok: false; error: string };
const rlsError = (msg?: string) =>
  /row-level security/i.test(msg ?? "") ? "Você só pode criar eventos nas suas disciplinas." : "Não foi possível salvar o evento.";

/** Painel de evento: criar num dia, ou editar um evento existente. */
export type Editor = { mode: "new"; date: Date } | { mode: "edit"; event: CalendarEvent };

type State = {
  events: CalendarEvent[];
  /** Curso → departamento (course_departments, 0026). */
  courseDept: Record<string, string>;
  loaded: boolean;
  editor: Editor | null;
  /** Dia que o calendário deve mostrar depois de salvar (o painel pede, o calendário segue). */
  focusDay: Date | null;
  load: () => Promise<void>;
  /** notify: avisar na hora os alunos da disciplina (0017). */
  add: (e: EventInput, notify?: boolean) => Promise<Result>;
  update: (id: string, e: EventInput) => Promise<Result>;
  remove: (id: string) => Promise<Result>;
  openEditor: (editor: Editor) => void;
  closeEditor: () => void;
};

/**
 * Eventos do calendário (provas, monitorias...), iguais para todo mundo. Só professor ou admin
 * cria; o banco confere (RLS da 0014/0015), aqui é só para esconder o que a pessoa não pode usar.
 */
export const useCalendar = create<State>()((set, get) => ({
  events: [],
  courseDept: {},
  loaded: false,
  editor: null,
  focusDay: null,

  load: async () => {
    const supabase = createClient();
    const [{ data, error }, depts] = await Promise.all([
      supabase.from("calendar_events").select(COLS).order("starts_at"),
      supabase.from("course_departments").select("course, dept"),
    ]);
    if (error) return;
    const map = Object.fromEntries(((depts.data ?? []) as { course: string; dept: string }[]).map((r) => [r.course, r.dept]));
    set({ events: (data as Row[]).map(toEvent), courseDept: map, loaded: true });
  },

  add: async (e, notify = false) => {
    // Conta suspensa ou banida não cria eventos (o banco também barra, 0031 e 0033).
    const denied = useStore.getState().blocked("publish");
    if (denied) return { ok: false, error: denied };
    const { data, error } = await createClient().from("calendar_events").insert({ ...toRow(e), notify }).select(COLS).single();
    if (error || !data) return { ok: false, error: rlsError(error?.message) };
    set({ events: [...get().events, toEvent(data as Row)].sort(byStart), focusDay: new Date(e.startsAt) });
    return { ok: true };
  },

  update: async (id, e) => {
    const { data, error } = await createClient().from("calendar_events").update(toRow(e)).eq("id", id).select(COLS).single();
    if (error || !data) return { ok: false, error: rlsError(error?.message) };
    set({ events: get().events.map((x) => (x.id === id ? toEvent(data as Row) : x)).sort(byStart), focusDay: new Date(e.startsAt) });
    return { ok: true };
  },

  remove: async (id) => {
    const { data, error } = await createClient().from("calendar_events").delete().eq("id", id).select("id");
    if (error || !data?.length) return { ok: false, error: "Não foi possível apagar o evento." };
    set({ events: get().events.filter((e) => e.id !== id) });
    return { ok: true };
  },

  openEditor: (editor) => set({ editor }),
  closeEditor: () => set({ editor: null }),
}));

/** Abre o calendário (se estiver minimizado) mostrando o dia (ex.: ao clicar numa notificação). */
export function showCalendarDay(date: Date) {
  try {
    localStorage.setItem("puccolab-calendario-minimizado", "0");
  } catch {
    // armazenamento bloqueado
  }
  window.dispatchEvent(new Event("puccolab-calendario"));
  useCalendar.setState({ focusDay: date });
}
