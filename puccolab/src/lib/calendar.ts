import type { CalendarEvent, CalendarKind, Recurrence } from "@/lib/types";

/**
 * Tipos de evento, cada um com a sua cor fixa (tokens do tema, que mudam no modo escuro):
 * a bolinha no calendário, o marcador na lista e o botão do tipo no painel usam a mesma cor.
 * O valor "aula" é o que fica no banco; na tela ele se chama Atividade Complementar.
 */
export const EVENT_KINDS: { value: CalendarKind; label: string; color: string; chip: string }[] = [
  { value: "prova", label: "Prova", color: "var(--color-red)", chip: "bg-red text-white" },
  { value: "monitoria", label: "Monitoria", color: "var(--color-green)", chip: "bg-green text-white" },
  { value: "entrega", label: "Entrega de trabalho", color: "var(--color-gold)", chip: "bg-gold text-white" },
  { value: "aula", label: "Atividade Complementar", color: "var(--color-blue)", chip: "bg-blue text-white" },
  { value: "outro", label: "Outro", color: "var(--color-stone)", chip: "bg-stone text-white" },
];
export const kindInfo = (k: CalendarKind) => EVENT_KINDS.find((x) => x.value === k) ?? EVENT_KINDS[4];

/** Cor do evento: sempre a do tipo. */
export const eventHex = (e: Pick<CalendarEvent, "kind">) => kindInfo(e.kind).color;

const WEEKDAYS_LONG = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MONTHS_LOWER = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Opções de repetição como no Google Agenda, com o texto conforme a data de início. */
export function recurrenceOptions(start: Date): { value: Recurrence; label: string }[] {
  const wd = WEEKDAYS_LONG[start.getDay()];
  return [
    { value: "none", label: "Não se repete" },
    { value: "daily", label: "Todos os dias" },
    { value: "weekly", label: `Semanal: cada ${wd}` },
    { value: "monthly", label: `Mensal: todo dia ${start.getDate()}` },
    { value: "yearly", label: `Anual: em ${start.getDate()} de ${MONTHS_LOWER[start.getMonth()]}` },
    { value: "weekdays", label: "Todos os dias úteis (segunda a sexta)" },
  ];
}

/** Chave "ano-mês-dia" (mês de 0 a 11) no fuso do navegador. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

const pad = (n: number) => String(n).padStart(2, "0");
/** Date local -> "aaaa-mm-dd". */
export const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Date local -> "HH:MM". */
export const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** "aaaa-mm-dd" e "HH:MM" (opcional) -> Date local; inválido devolve null. */
export function parseLocal(date: string, time = "00:00") {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!dm || !tm) return null;
  const [y, m, d, h, min] = [Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Number(tm[1]), Number(tm[2])];
  if (h > 23 || min > 59) return null;
  const out = new Date(y, m, d, h, min);
  return out.getMonth() === m && out.getDate() === d ? out : null;
}

/** Uma ocorrência de um evento (o próprio evento ou uma das repetições). */
export type Occurrence = { event: CalendarEvent; start: Date; end: Date };

/** Duração do evento em ms (sem fim: 1 hora; dia inteiro sem fim: 1 dia). */
function durationOf(e: CalendarEvent, start: Date) {
  if (e.endsAt) return new Date(e.endsAt).getTime() - start.getTime();
  return e.allDay ? 86_400_000 : 3_600_000;
}

/**
 * Ocorrências do evento que tocam o intervalo [from, to). As repetições seguem o dia e a hora
 * locais do início (mensal no mesmo dia do mês, pulando meses sem esse dia, como o Google).
 */
export function occurrences(e: CalendarEvent, from: Date, to: Date): Occurrence[] {
  const first = new Date(e.startsAt);
  const dur = durationOf(e, first);
  const until = e.recurrenceUntil ? parseLocal(e.recurrenceUntil, "23:59") : null;
  const out: Occurrence[] = [];
  const push = (s: Date) => {
    const end = new Date(s.getTime() + dur);
    if (end > from && s < to) out.push({ event: e, start: s, end });
  };
  if (e.recurrence === "none") {
    push(first);
    return out;
  }
  const [y, m, d, h, min] = [first.getFullYear(), first.getMonth(), first.getDate(), first.getHours(), first.getMinutes()];
  for (let k = 0; k < 5000; k++) {
    let s: Date;
    if (e.recurrence === "daily" || e.recurrence === "weekdays") s = new Date(y, m, d + k, h, min);
    else if (e.recurrence === "weekly") s = new Date(y, m, d + 7 * k, h, min);
    else if (e.recurrence === "monthly") {
      s = new Date(y, m + k, d, h, min);
      if (s.getDate() !== d) continue; // mês sem esse dia (ex.: 31)
    } else {
      s = new Date(y + k, m, d, h, min);
      if (s.getMonth() !== m) continue; // 29 de fevereiro fora de ano bissexto
    }
    if (s >= to || (until && s > until)) break;
    if (e.recurrence === "weekdays" && (s.getDay() === 0 || s.getDay() === 6)) continue;
    push(s);
  }
  return out;
}

/** Todas as ocorrências dos eventos no intervalo, em ordem de início. */
export function occurrencesIn(events: CalendarEvent[], from: Date, to: Date) {
  return events.flatMap((e) => occurrences(e, from, to)).sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** "14:00", "14:00–16:00" ou "Dia inteiro". */
export function timeRange(o: Pick<Occurrence, "start" | "end"> & { event: Pick<CalendarEvent, "allDay" | "endsAt"> }) {
  if (o.event.allDay) return "Dia inteiro";
  const fmt = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return o.event.endsAt ? `${fmt(o.start)}–${fmt(o.end)}` : fmt(o.start);
}

/** Texto da repetição para mostrar no evento ("Toda segunda-feira até 10/12"). */
export function recurrenceText(e: CalendarEvent) {
  if (e.recurrence === "none") return null;
  const label = recurrenceOptions(new Date(e.startsAt)).find((o) => o.value === e.recurrence)?.label ?? "";
  if (!e.recurrenceUntil) return label;
  const u = parseLocal(e.recurrenceUntil);
  return u ? `${label}, até ${u.toLocaleDateString("pt-BR")}` : label;
}

/** Filtro do calendário (Minhas matérias, Atividades complementares ou Tudo). */
export type CalFilter = "mine" | "activities" | "all";

/**
 * O que o filtro mostra. "Minhas matérias": provas e entregas das disciplinas que o aluno cursa e
 * as atividades complementares do departamento do curso dele. "Atividades complementares": as de
 * todos os departamentos. "Tudo": tudo.
 */
export function filterEvents(events: CalendarEvent[], filter: CalFilter, mySubjects: string[], myDept: string | null) {
  if (filter === "all") return events;
  if (filter === "activities") return events.filter((e) => e.kind === "aula");
  return events.filter(
    (e) =>
      ((e.kind === "prova" || e.kind === "entrega") && !!e.subjectCode && mySubjects.includes(e.subjectCode)) ||
      (e.kind === "aula" && !!myDept && e.dept === myDept),
  );
}

