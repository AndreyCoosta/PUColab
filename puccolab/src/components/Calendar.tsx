"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, MapPin, Plus, X } from "lucide-react";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useCalendar } from "@/store/useCalendar";
import { useUI } from "@/store/useUI";
import { canManageCalendar, type CalendarEvent, type CalendarKind } from "@/lib/types";
import { EVENT_KINDS, dayKey, kindInfo, timeRange, toIso } from "@/lib/calendar";
import ComboField from "@/components/ComboField";
import LabelInput from "@/components/LabelInput";

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];
const WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

// Data de hoje como texto "ano-mês-dia". No servidor é null, para o HTML não divergir do cliente.
const subscribe = () => () => {};
const todaySnapshot = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

// Calendário minimizado ou não, lembrado neste navegador. No servidor é sempre aberto.
const COLLAPSED_KEY = "puccolab-calendario-minimizado";
const COLLAPSED_EVENT = "puccolab-calendario";
const subscribeCollapsed = (onChange: () => void) => {
  window.addEventListener(COLLAPSED_EVENT, onChange);
  return () => window.removeEventListener(COLLAPSED_EVENT, onChange);
};
const collapsedSnapshot = () => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};
function setCollapsed(value: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, value ? "1" : "0");
  } catch {
    // armazenamento bloqueado: não lembra entre visitas
  }
  window.dispatchEvent(new Event(COLLAPSED_EVENT));
}

type Day = { y: number; m: number; d: number };

/**
 * Calendário da turma: provas, monitorias, entregas... marcadas por professores e admins e
 * vistas por todo mundo. As setas passam os meses; clicar num dia mostra os eventos dele, e
 * quem pode marcar adiciona um evento ali. Abaixo, os próximos eventos.
 */
export default function Calendar() {
  const todayKey = useSyncExternalStore(subscribe, todaySnapshot, () => null);
  const [ty, tm, td] = todayKey ? todayKey.split("-").map(Number) : [2026, 0, 0];
  // Mês exibido como número corrido (ano * 12 + mês); null = mês de hoje.
  const [picked, setPicked] = useState<number | null>(null);
  const [selected, setSelected] = useState<Day | null>(null);
  const [adding, setAdding] = useState(false);
  const [listOpen, setListOpen] = useState(true);
  const collapsed = useSyncExternalStore(subscribeCollapsed, collapsedSnapshot, () => false);

  const user = useStore((s) => s.user);
  const canManage = canManageCalendar(user);
  const { events, loaded, load } = useCalendar();
  useEffect(() => {
    if (!loaded) load();
  }, [loaded, load]);

  const index = picked ?? ty * 12 + tm;
  const year = Math.floor(index / 12);
  const month = index % 12;
  const first = new Date(year, month, 1).getDay();
  const total = new Date(year, month + 1, 0).getDate();
  const cells = [...Array<null>(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];

  // Eventos por dia (no fuso de quem está vendo).
  const byDay = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    const k = dayKey(new Date(e.startsAt));
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  const day = selected ?? (todayKey ? { y: ty, m: tm, d: td } : null);
  const dayEvents = day ? (byDay.get(`${day.y}-${day.m}-${day.d}`) ?? []) : [];
  // De hoje em diante (início do dia; no servidor, sem data, a lista fica vazia).
  const fromToday = todayKey ? new Date(ty, tm, td).getTime() : Infinity;
  const upcoming = events.filter((e) => new Date(e.startsAt).getTime() >= fromToday).slice(0, 6);

  function openDay(d: Day) {
    setSelected(d);
    setAdding(false);
  }

  const arrow =
    "flex size-8 items-center justify-center rounded-[10px] border border-rule text-stone hover:bg-paper hover:text-ink";

  return (
    <>
      {/* Fechado, o botão ocupa a caixa inteira: o sombreado do mouse cobre a seção toda. */}
      <section
        aria-label="Calendário"
        className={`overflow-hidden rounded-xl border border-rule bg-surface ${collapsed ? "" : "p-4"}`}
      >
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          aria-controls="calendario-corpo"
          className={`flex items-center justify-between text-left hover:bg-paper ${
            collapsed ? "w-full px-4 py-3.5" : "-m-1 w-[calc(100%+.5rem)] rounded-[10px] p-1"
          }`}
        >
          <span className="text-[.95rem] font-semibold">Calendário</span>
          {collapsed ? <ChevronDown size={17} className="text-stone" /> : <ChevronUp size={17} className="text-stone" />}
          <span className="sr-only">{collapsed ? "Expandir" : "Minimizar"}</span>
        </button>

        <div id="calendario-corpo" hidden={collapsed} className="mt-3">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" onClick={() => setPicked(index - 1)} aria-label="Mês anterior" className={arrow}>
              <ChevronLeft size={16} />
            </button>
            <h3 aria-live="polite" className="font-display text-[1.1rem] font-semibold text-blue-deep">
              {MONTHS[month]} <span className="font-normal text-stone">{year}</span>
            </h3>
            <button type="button" onClick={() => setPicked(index + 1)} aria-label="Próximo mês" className={arrow}>
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center text-[.74rem] font-medium text-stone-light">
            {WEEKDAYS.map((w, i) => (
              <span key={i} className="py-1">
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, i) => {
              if (!d) return <span key={`v${i}`} />;
              const list = byDay.get(`${year}-${month}-${d}`) ?? [];
              const kinds = [...new Set(list.map((e) => e.kind))].slice(0, 3);
              const today = year === ty && month === tm && d === td;
              const isSel = !!day && day.y === year && day.m === month && day.d === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => openDay({ y: year, m: month, d })}
                  aria-pressed={isSel}
                  aria-label={`${d} de ${MONTHS[month]} de ${year}${today ? " (hoje)" : ""}${list.length ? `, ${list.length} ${list.length === 1 ? "evento" : "eventos"}` : ""}`}
                  className={`relative flex aspect-square items-center justify-center rounded-[10px] text-[.85rem] tabular-nums transition-colors ${
                    isSel
                      ? "bg-blue-mist font-semibold text-blue-deep"
                      : today
                        ? "font-semibold text-blue-deep ring-1 ring-inset ring-blue hover:bg-paper"
                        : "hover:bg-paper"
                  }`}
                >
                  {d}
                  {kinds.length > 0 && (
                    <span className="absolute bottom-[4px] flex gap-[3px]">
                      {kinds.map((k) => (
                        <span key={k} className={`size-[5px] rounded-full ${kindInfo(k).dot}`} />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {day && (
            <div className="mt-3 border-t border-rule pt-3">
              <p className="mb-2 text-[.82rem] font-semibold">
                {day.d} de {MONTHS[day.m].toLowerCase()}
                <span className="font-normal text-stone"> · {WEEKDAYS_SHORT[new Date(day.y, day.m, day.d).getDay()]}</span>
              </p>
              {dayEvents.length > 0 ? (
                <ul className="grid gap-2">
                  {dayEvents.map((e) => (
                    <EventRow key={e.id} event={e} />
                  ))}
                </ul>
              ) : (
                <p className="text-[.78rem] text-stone">Nada marcado neste dia.</p>
              )}
            </div>
          )}

          {/* Professor e admin: criar evento (professor, só nas disciplinas dele). */}
          {canManage && (
            <div className="mt-3 border-t border-rule pt-3">
              {adding && day ? (
                <EventForm
                  initial={day}
                  onClose={() => setAdding(false)}
                  onSaved={(d) => {
                    setPicked(d.y * 12 + d.m);
                    openDay(d);
                  }}
                />
              ) : (
                <button type="button" onClick={() => setAdding(true)} className="btn btn-secondary w-full justify-center">
                  <Plus size={15} /> Criar evento
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Próximos eventos, de hoje em diante; clicar leva ao dia no calendário. */}
      {upcoming.length > 0 && !collapsed && (
        <section aria-label="Próximos eventos" className="rounded-xl border border-rule bg-surface">
          <button
            type="button"
            onClick={() => setListOpen(!listOpen)}
            aria-expanded={listOpen}
            aria-controls="proximos-eventos"
            className="flex w-full items-center justify-between gap-2 rounded-xl px-4 py-3 text-left"
          >
            <span className="font-display text-[.95rem] font-semibold">Próximos eventos</span>
            <ChevronDown size={16} className={`text-stone transition-transform ${listOpen ? "" : "-rotate-90"}`} />
          </button>
          <ul id="proximos-eventos" hidden={!listOpen} className="divide-y divide-rule border-t border-rule">
            {upcoming.map((e) => {
              const d = new Date(e.startsAt);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setPicked(d.getFullYear() * 12 + d.getMonth());
                      openDay({ y: d.getFullYear(), m: d.getMonth(), d: d.getDate() });
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-paper"
                  >
                    <span className="w-9 shrink-0 text-center leading-tight">
                      <span className="block text-[1.05rem] font-semibold tabular-nums">{d.getDate()}</span>
                      <span className="block text-[.68rem] uppercase text-stone">{MONTHS[d.getMonth()].slice(0, 3)}</span>
                    </span>
                    <EventText event={e} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

/** Tipo, disciplina, título, hora e local de um evento. */
function EventText({ event: e }: { event: CalendarEvent }) {
  const subjects = useAllSubjects();
  const subject = e.subjectCode ? subjects.find((s) => s.code === e.subjectCode) : null;
  const info = kindInfo(e.kind);
  return (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded px-1.5 py-[1px] text-[.68rem] font-semibold ${info.tag}`}>{info.label}</span>
        {subject && <span className="truncate text-[.8rem] font-medium">{subject.name}</span>}
      </span>
      {e.title && <span className="mt-0.5 block text-[.82rem]">{e.title}</span>}
      <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[.74rem] text-stone">
        <span className="inline-flex items-center gap-1">
          <Clock size={12} /> {timeRange(e)}
        </span>
        {e.location && (
          <span className="inline-flex items-center gap-1">
            <MapPin size={12} /> {e.location}
          </span>
        )}
      </span>
    </span>
  );
}

/** Evento na lista do dia; quem criou (ou admin) pode apagar. */
function EventRow({ event: e }: { event: CalendarEvent }) {
  const user = useStore((s) => s.user);
  const remove = useCalendar((s) => s.remove);
  const showToast = useUI((s) => s.showToast);
  const canDelete = !!user && ((user.id === e.createdBy && canManageCalendar(user)) || user.isAdmin);
  return (
    <li className="flex items-start gap-2 rounded-xl bg-paper px-3 py-2.5">
      <EventText event={e} />
      {canDelete && (
        <button
          type="button"
          onClick={async () => {
            const res = await remove(e.id);
            showToast(res.ok ? "Evento apagado." : res.error);
          }}
          aria-label="Apagar evento"
          className="-mr-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-stone hover:bg-chip hover:text-red-deep"
        >
          <X size={15} />
        </button>
      )}
    </li>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Formulário de evento. Professor escolhe só entre as disciplinas dele (obrigatória); admin,
 * qualquer uma ou nenhuma (evento geral). O banco confere de novo (0015).
 */
function EventForm({ initial, onClose, onSaved }: { initial: Day; onClose: () => void; onSaved: (d: Day) => void }) {
  const subjects = useAllSubjects();
  const user = useStore((s) => s.user);
  const mySubjects = useStore((s) => s.mySubjects);
  const isAdmin = !!user?.isAdmin;
  const mine = subjects.filter((s) => mySubjects.includes(s.code));
  const [date, setDate] = useState(`${initial.y}-${pad(initial.m + 1)}-${pad(initial.d)}`);
  const add = useCalendar((s) => s.add);
  const showToast = useUI((s) => s.showToast);
  const [kind, setKind] = useState<CalendarKind | "">("");
  const [subject, setSubject] = useState("");
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("14:00");
  const [end, setEnd] = useState("16:00");
  const [location, setLocation] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (saving) return;
    if (!kind) return setError("Escolha o tipo do evento.");
    const typed = subject.trim().toUpperCase();
    const allowed = isAdmin ? subjects : mine;
    const code = typed ? (allowed.find((s) => s.code === typed || `${s.code} · ${s.name}`.toUpperCase() === typed)?.code ?? null) : null;
    if (!isAdmin && !code) return setError("Escolha uma das suas disciplinas.");
    if (typed && !code) return setError("Escolha uma disciplina da lista (ou deixe em branco).");
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!dm) return setError("Informe a data.");
    const day = { y: Number(dm[1]), m: Number(dm[2]) - 1, d: Number(dm[3]) };
    const startsAt = toIso(day.y, day.m, day.d, start);
    if (!startsAt) return setError("Informe a hora de início.");
    const endsAt = end ? toIso(day.y, day.m, day.d, end) : null;
    if (end && (!endsAt || endsAt <= startsAt)) return setError("O fim precisa ser depois do início.");
    if (kind === "outro" && !title.trim()) return setError("Dê um título ao evento.");

    setSaving(true);
    const res = await add({ subjectCode: code, kind, title: title.trim() || null, startsAt, endsAt, location: location.trim() || null });
    setSaving(false);
    if (!res.ok) return setError(res.error);
    showToast("Evento criado no calendário.");
    onSaved(day);
    onClose();
  }

  if (!isAdmin && mine.length === 0) {
    return (
      <div className="grid gap-2.5">
        <p className="text-[.8rem] text-stone">
          Você ainda não tem disciplinas no seu perfil. Professores só criam eventos para as disciplinas que lecionam.
        </p>
        <button type="button" onClick={onClose} className="btn btn-ghost justify-center">
          Fechar
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={save} onInput={() => error && setError("")} noValidate aria-label="Criar evento" className="grid gap-3">
      <p className="text-[.85rem] font-semibold">Novo evento</p>
      <ComboField
        label="Tipo"
        value={kind}
        onChange={(v) => {
          setKind(v as CalendarKind);
          setError("");
        }}
        options={EVENT_KINDS.map((k) => ({ value: k.value, label: k.label }))}
      />
      {isAdmin ? (
        <ComboField
          label="Disciplina (opcional)"
          value={subject}
          onChange={(v) => {
            setSubject(v);
            setError("");
          }}
          options={subjects.map((s) => ({ value: s.code, label: `${s.code} · ${s.name}` }))}
          allowCustom
        />
      ) : (
        <ComboField
          label="Disciplina"
          value={subject}
          onChange={(v) => {
            setSubject(v);
            setError("");
          }}
          options={mine.map((s) => ({ value: s.code, label: `${s.code} · ${s.name}` }))}
        />
      )}
      <LabelInput label={kind === "outro" ? "Título" : "Título (opcional)"} type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      <LabelInput label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <LabelInput label="Início" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
      <LabelInput label="Fim (opcional)" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
      <LabelInput label="Local (opcional)" type="text" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} />
      {error && (
        <p role="alert" className="text-[.8rem] text-red-deep">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="btn btn-ghost flex-1 justify-center">
          Cancelar
        </button>
        <button type="submit" disabled={saving} className="btn btn-primary flex-1 justify-center">
          {saving ? "Salvando…" : "Criar"}
        </button>
      </div>
    </form>
  );
}
