"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, MapPin, Pencil, Plus, Repeat, Video } from "lucide-react";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useCalendar } from "@/store/useCalendar";
import { canManageCalendar } from "@/lib/types";
import ChoiceMenu from "@/components/ChoiceMenu";
import { dayKey, eventHex, filterEvents, type CalFilter, kindInfo, occurrencesIn, recurrenceText, timeRange, type Occurrence } from "@/lib/calendar";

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

// Filtro do calendário, lembrado neste navegador. Sem escolha salva, vale o padrão da conta.
const FILTER_KEY = "puccolab-calendario-filtro";
const FILTER_EVENT = "puccolab-calendario-filtro";
const subscribeFilter = (onChange: () => void) => {
  window.addEventListener(FILTER_EVENT, onChange);
  return () => window.removeEventListener(FILTER_EVENT, onChange);
};
const filterSnapshot = (): CalFilter | null => {
  try {
    const v = localStorage.getItem(FILTER_KEY);
    return v === "mine" || v === "activities" || v === "all" ? v : null;
  } catch {
    return null;
  }
};
function saveFilter(value: CalFilter) {
  try {
    localStorage.setItem(FILTER_KEY, value);
  } catch {
    // armazenamento bloqueado: vale só para esta visita
  }
  window.dispatchEvent(new Event(FILTER_EVENT));
}

type Day = { y: number; m: number; d: number };

/**
 * Calendário da turma: provas, monitorias, entregas... criadas por professores e admins (no
 * painel de evento, EventDialog) e vistas por todo mundo. As setas passam os meses; clicar num
 * dia mostra os eventos dele. Eventos que se repetem ou duram vários dias aparecem em cada dia.
 */
export default function Calendar() {
  const todayKey = useSyncExternalStore(subscribe, todaySnapshot, () => null);
  const [ty, tm, td] = todayKey ? todayKey.split("-").map(Number) : [2026, 0, 0];
  // Mês exibido como número corrido (ano * 12 + mês); null = mês de hoje.
  const [picked, setPicked] = useState<number | null>(null);
  const [selected, setSelected] = useState<Day | null>(null);
  const [listOpen, setListOpen] = useState(true);
  const collapsed = useSyncExternalStore(subscribeCollapsed, collapsedSnapshot, () => false);

  const user = useStore((s) => s.user);
  const canManage = canManageCalendar(user);
  const { events, loaded, load, openEditor, focusDay, courseDept } = useCalendar();
  const mySubjects = useStore((s) => s.mySubjects);
  // "Minhas matérias" só vale para aluno (tem curso e disciplinas); para ele é o padrão.
  const isStudent = user?.role === "aluno";
  const myDept = user?.course ? (courseDept[user.course] ?? null) : null;
  const storedFilter = useSyncExternalStore(subscribeFilter, filterSnapshot, () => null);
  const filter: CalFilter = storedFilter && (storedFilter !== "mine" || isStudent) ? storedFilter : isStudent ? "mine" : "all";
  // O terceiro texto é o que aparece no botão (o calendário é estreito).
  const filterOptions: [CalFilter, string, string?][] = [
    ...(isStudent ? ([["mine", "Minhas matérias"]] as [CalFilter, string][]) : []),
    ["activities", "Atividades complementares", "Complementares"],
    ["all", "Tudo"],
  ];
  const shown = filterEvents(events, filter, mySubjects, myDept);
  useEffect(() => {
    if (!loaded) load();
  }, [loaded, load]);

  // Depois de salvar um evento, o calendário vai para o dia dele.
  const [shownFocus, setShownFocus] = useState<Date | null>(null);
  if (focusDay !== shownFocus) {
    setShownFocus(focusDay);
    if (focusDay) {
      setPicked(focusDay.getFullYear() * 12 + focusDay.getMonth());
      setSelected({ y: focusDay.getFullYear(), m: focusDay.getMonth(), d: focusDay.getDate() });
    }
  }

  const index = picked ?? ty * 12 + tm;
  const year = Math.floor(index / 12);
  const month = index % 12;
  const first = new Date(year, month, 1).getDay();
  const total = new Date(year, month + 1, 0).getDate();
  const cells = [...Array<null>(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];

  // Ocorrências do mês, em cada dia que tocam (evento de vários dias aparece em todos).
  const byDay = new Map<string, Occurrence[]>();
  for (const o of occurrencesIn(shown, new Date(year, month, 1), new Date(year, month + 1, 1))) {
    const last = new Date(o.end.getTime() - 1);
    for (let d = new Date(o.start.getFullYear(), o.start.getMonth(), o.start.getDate()); d <= last; d.setDate(d.getDate() + 1)) {
      const k = dayKey(d);
      byDay.set(k, [...(byDay.get(k) ?? []), o]);
    }
  }
  const day = selected ?? (todayKey ? { y: ty, m: tm, d: td } : null);
  const dayOccurrences = day
    ? occurrencesIn(shown, new Date(day.y, day.m, day.d), new Date(day.y, day.m, day.d + 1))
    : [];
  // Próximas ocorrências, de hoje até um ano à frente (no servidor, sem data, nenhuma).
  // Aluno: só os eventos das matérias que cursa ("Minhas disciplinas") e os gerais (sem disciplina).
  const upcoming = todayKey ? occurrencesIn(shown, new Date(ty, tm, td), new Date(ty + 1, tm, td)).slice(0, 6) : [];

  const arrow =
    "flex size-8 items-center justify-center rounded-[10px] border border-rule text-stone hover:bg-paper hover:text-ink";

  return (
    <>
      {/* Fechado, o botão ocupa a caixa inteira: o sombreado do mouse cobre a seção toda. */}
      <section
        aria-label="Calendário"
        // shrink-0: na coluna da direita (flex com altura máxima) o calendário não pode ser espremido
        className={`shrink-0 overflow-hidden rounded-xl border border-rule bg-surface ${collapsed ? "" : "p-4"}`}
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
          {/* Filtro: vale para o calendário e para "Próximos eventos". */}
          <div className="mb-3">
            <ChoiceMenu label="Mostrar" align="left" options={filterOptions} value={filter} onChange={saveFilter} />
          </div>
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
              const colors = [...new Set(list.map((o) => eventHex(o.event)))].slice(0, 3);
              const today = year === ty && month === tm && d === td;
              const isSel = !!day && day.y === year && day.m === month && day.d === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelected({ y: year, m: month, d })}
                  aria-pressed={isSel}
                  aria-label={`${d} de ${MONTHS[month]} de ${year}${today ? " (hoje)" : ""}${list.length ? `, ${list.length} ${list.length === 1 ? "evento" : "eventos"}` : ""}`}
                  // Dia com evento: fundo na cor do (primeiro) evento e número em negrito.
                  style={!isSel && colors.length ? { background: `color-mix(in srgb, ${colors[0]} 22%, transparent)` } : undefined}
                  className={`relative flex aspect-square items-center justify-center rounded-[10px] text-[.85rem] tabular-nums transition-[filter,background-color] ${
                    isSel
                      ? "bg-blue-mist font-semibold text-blue-deep ring-1 ring-inset ring-blue"
                      : today
                        ? "font-semibold text-blue-deep ring-1 ring-inset ring-blue hover:bg-paper"
                        : colors.length
                          ? "font-semibold text-ink hover:brightness-125"
                          : "hover:bg-paper"
                  }`}
                >
                  {d}
                  {colors.length > 0 && (
                    <span className="absolute bottom-[3px] flex gap-[3px]">
                      {colors.map((c) => (
                        <span key={c} className="size-[6px] rounded-full" style={{ background: c }} />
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
              {dayOccurrences.length > 0 ? (
                // muitos eventos no dia: a lista rola e o calendário continua à vista
                <ul className="-mr-1.5 grid max-h-[260px] gap-2 overflow-y-auto pr-1.5">
                  {dayOccurrences.map((o) => (
                    <EventRow key={`${o.event.id}-${o.start.getTime()}`} occurrence={o} />
                  ))}
                </ul>
              ) : (
                <p className="text-[.78rem] text-stone">Nada marcado neste dia.</p>
              )}
            </div>
          )}

          {/* Professor e admin: abre o painel de evento (professor, só nas disciplinas dele). */}
          {canManage && day && (
            <div className="mt-3 border-t border-rule pt-3">
              <button
                type="button"
                onClick={() => openEditor({ mode: "new", date: new Date(day.y, day.m, day.d) })}
                className="btn btn-secondary w-full justify-center"
              >
                <Plus size={15} /> Criar evento
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Próximos eventos, de hoje em diante (aparece mesmo com o calendário minimizado);
          clicar leva ao dia no calendário, abrindo-o se estiver minimizado. */}
      {/* Aparece sempre para quem entrou (com o aviso quando não há nada); visitante, só com eventos. */}
      {(upcoming.length > 0 || user) && (
        <section aria-label="Próximos eventos" className="shrink-0 rounded-xl border border-rule bg-surface">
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
          {upcoming.length === 0 && listOpen && (
            <p className="border-t border-rule px-4 py-3 text-[.82rem] text-stone">
              {filter === "mine"
                ? "Nenhuma prova, entrega ou atividade complementar marcada para você."
                : filter === "activities"
                  ? "Nenhuma atividade complementar marcada."
                  : "Nenhum evento marcado."}
            </p>
          )}
          <ul id="proximos-eventos" hidden={!listOpen || upcoming.length === 0} className="max-h-[340px] divide-y divide-rule overflow-y-auto border-t border-rule">
            {upcoming.map((o) => {
              const d = o.start;
              return (
                <li key={`${o.event.id}-${d.getTime()}`}>
                  <button
                    type="button"
                    onClick={() => {
                      if (collapsed) setCollapsed(false);
                      setPicked(d.getFullYear() * 12 + d.getMonth());
                      setSelected({ y: d.getFullYear(), m: d.getMonth(), d: d.getDate() });
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-paper"
                  >
                    <span className="w-9 shrink-0 text-center leading-tight">
                      <span className="block text-[1.05rem] font-semibold tabular-nums">{d.getDate()}</span>
                      <span className="block text-[.68rem] uppercase text-stone">{MONTHS[d.getMonth()].slice(0, 3)}</span>
                    </span>
                    <EventText occurrence={o} />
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

/** Cor, tipo, disciplina, título, hora e local de uma ocorrência. */
function EventText({ occurrence: o, full = false }: { occurrence: Occurrence; full?: boolean }) {
  const subjects = useAllSubjects();
  const e = o.event;
  const subject = e.subjectCode ? subjects.find((s) => s.code === e.subjectCode) : null;
  const repeat = recurrenceText(e);
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-start gap-2">
        <span className="mt-[5px] size-2.5 shrink-0 rounded-[3px]" style={{ background: eventHex(e) }} aria-hidden />
        <span className="min-w-0">
          <span className="block text-[.86rem] font-semibold leading-snug">{e.title ?? kindInfo(e.kind).label}</span>
          <span className="block text-[.74rem] text-stone">
            {kindInfo(e.kind).label}
            {subject && ` · ${subject.name}`}
            {e.dept && ` · ${e.dept}`}
          </span>
        </span>
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pl-[18px] text-[.74rem] text-stone">
        <span className="inline-flex items-center gap-1">
          <Clock size={12} /> {timeRange(o)}
        </span>
        {e.location && (
          <span className="inline-flex items-center gap-1">
            <MapPin size={12} /> {e.location}
          </span>
        )}
        {full && repeat && (
          <span className="inline-flex items-center gap-1">
            <Repeat size={12} /> {repeat}
          </span>
        )}
      </span>
      {full && e.meetingUrl && (
        <a
          href={e.meetingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1.5 ml-[18px] inline-flex items-center gap-1 text-[.76rem] font-medium text-blue-deep hover:underline"
        >
          <Video size={13} /> Entrar na videochamada
        </a>
      )}
      {full && e.description && <span className="mt-1.5 block whitespace-pre-line pl-[18px] text-[.78rem] text-ink">{e.description}</span>}
    </span>
  );
}

/** Evento na lista do dia; quem criou (ou admin) pode editar. */
function EventRow({ occurrence: o }: { occurrence: Occurrence }) {
  const user = useStore((s) => s.user);
  const openEditor = useCalendar((s) => s.openEditor);
  const e = o.event;
  const canEdit = !!user && ((user.id === e.createdBy && canManageCalendar(user)) || user.isAdmin);
  return (
    <li className="flex items-start gap-2 rounded-xl bg-paper px-3 py-2.5">
      <EventText occurrence={o} full />
      {canEdit && (
        <button
          type="button"
          onClick={() => openEditor({ mode: "edit", event: e })}
          aria-label="Editar evento"
          className="-mr-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-stone hover:bg-chip hover:text-ink"
        >
          <Pencil size={14} />
        </button>
      )}
    </li>
  );
}
