"use client";

import { create } from "zustand";
import { createClient } from "@/lib/supabase/client";
import type { CalendarEvent, CalendarKind } from "@/lib/types";

type Row = {
  id: string;
  subject_code: string | null;
  kind: CalendarKind;
  title: string | null;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  created_by: string;
};
const COLS = "id, subject_code, kind, title, starts_at, ends_at, location, created_by";
const toEvent = (r: Row): CalendarEvent => ({
  id: r.id,
  subjectCode: r.subject_code,
  kind: r.kind,
  title: r.title,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  location: r.location,
  createdBy: r.created_by,
});
const byStart = (a: CalendarEvent, b: CalendarEvent) => a.startsAt.localeCompare(b.startsAt);

export type NewEvent = {
  subjectCode: string | null;
  kind: CalendarKind;
  title: string | null;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
};
type Result = { ok: true } | { ok: false; error: string };

type State = {
  events: CalendarEvent[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (e: NewEvent) => Promise<Result>;
  remove: (id: string) => Promise<Result>;
};

/**
 * Eventos do calendário (provas, monitorias...), iguais para todo mundo. Só professor ou admin
 * cria; o banco confere (RLS da 0014), aqui é só para esconder o formulário de quem não pode.
 */
export const useCalendar = create<State>()((set, get) => ({
  events: [],
  loaded: false,

  load: async () => {
    const { data, error } = await createClient().from("calendar_events").select(COLS).order("starts_at");
    if (!error) set({ events: (data as Row[]).map(toEvent), loaded: true });
  },

  add: async (e) => {
    const { data, error } = await createClient()
      .from("calendar_events")
      .insert({ subject_code: e.subjectCode, kind: e.kind, title: e.title, starts_at: e.startsAt, ends_at: e.endsAt, location: e.location })
      .select(COLS)
      .single();
    if (error || !data) {
      return { ok: false, error: /row-level security/i.test(error?.message ?? "") ? "Só professores e admins podem marcar no calendário." : "Não foi possível salvar o evento." };
    }
    set({ events: [...get().events, toEvent(data as Row)].sort(byStart) });
    return { ok: true };
  },

  remove: async (id) => {
    const { data, error } = await createClient().from("calendar_events").delete().eq("id", id).select("id");
    if (error || !data?.length) return { ok: false, error: "Não foi possível apagar o evento." };
    set({ events: get().events.filter((e) => e.id !== id) });
    return { ok: true };
  },
}));
