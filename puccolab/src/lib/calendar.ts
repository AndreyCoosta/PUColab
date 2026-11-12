import type { CalendarEvent, CalendarKind } from "@/lib/types";

/** Tipos de evento do calendário, com rótulo e cor (bolinha no dia e etiqueta na lista). */
export const EVENT_KINDS: { value: CalendarKind; label: string; dot: string; tag: string }[] = [
  { value: "prova", label: "Prova", dot: "bg-red", tag: "bg-red-mist text-red-deep" },
  { value: "monitoria", label: "Monitoria", dot: "bg-green", tag: "bg-green-mist text-green-deep" },
  { value: "entrega", label: "Entrega de trabalho", dot: "bg-gold", tag: "bg-gold-mist text-gold-deep" },
  { value: "aula", label: "Aula especial", dot: "bg-blue", tag: "bg-blue-mist text-blue-deep" },
  { value: "outro", label: "Outro", dot: "bg-stone", tag: "bg-chip text-stone" },
];
export const kindInfo = (k: CalendarKind) => EVENT_KINDS.find((x) => x.value === k) ?? EVENT_KINDS[4];

/** Chave "ano-mês-dia" (mês de 0 a 11) no fuso do navegador. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** "14:00" ou "14:00–16:00". */
export function timeRange(e: Pick<CalendarEvent, "startsAt" | "endsAt">) {
  const fmt = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return e.endsAt ? `${fmt(e.startsAt)}–${fmt(e.endsAt)}` : fmt(e.startsAt);
}

/** Data local (ano, mês 0-11, dia) e hora "HH:MM" viram ISO; hora inválida devolve null. */
export function toIso(y: number, m: number, d: number, hhmm: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!match) return null;
  const h = Number(match[1]);
  const min = Number(match[2]);
  if (h > 23 || min > 59) return null;
  return new Date(y, m, d, h, min).toISOString();
}
