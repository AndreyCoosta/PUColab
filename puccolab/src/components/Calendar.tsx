"use client";

import { useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";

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

type Mark = { y: number; m: number; d: number };
const keyOf = ({ y, m, d }: Mark) => `${y}-${m}-${d}`;

/**
 * Calendário com ano: as setas passam os meses (dezembro segue para janeiro do ano seguinte).
 * Clicar num dia marca com uma bolinha; os dias marcados aparecem numa aba abaixo do calendário.
 */
export default function Calendar() {
  const todayKey = useSyncExternalStore(subscribe, todaySnapshot, () => null);
  const [ty, tm, td] = todayKey ? todayKey.split("-").map(Number) : [2026, 0, 0];
  // Mês exibido como número corrido (ano * 12 + mês); null = mês de hoje.
  const [picked, setPicked] = useState<number | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [listOpen, setListOpen] = useState(true);
  const collapsed = useSyncExternalStore(subscribeCollapsed, collapsedSnapshot, () => false);

  const index = picked ?? ty * 12 + tm;
  const year = Math.floor(index / 12);
  const month = index % 12;
  const first = new Date(year, month, 1).getDay();
  const total = new Date(year, month + 1, 0).getDate();
  const cells = [...Array<null>(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];

  const markedHere = marks.filter((k) => k.y === year && k.m === month).length;
  const sorted = [...marks].sort((a, b) => new Date(a.y, a.m, a.d).getTime() - new Date(b.y, b.m, b.d).getTime());

  const toggle = (d: number) => {
    const mark = { y: year, m: month, d };
    setMarks((cur) => (cur.some((k) => keyOf(k) === keyOf(mark)) ? cur.filter((k) => keyOf(k) !== keyOf(mark)) : [...cur, mark]));
  };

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
          {cells.map((day, i) => {
            if (!day) return <span key={`v${i}`} />;
            const on = marks.some((k) => k.y === year && k.m === month && k.d === day);
            const today = year === ty && month === tm && day === td;
            return (
              <button
                key={day}
                type="button"
                onClick={() => toggle(day)}
                aria-pressed={on}
                aria-label={`${day} de ${MONTHS[month]} de ${year}${today ? " (hoje)" : ""}`}
                className={`relative flex aspect-square items-center justify-center rounded-[10px] text-[.85rem] tabular-nums transition-colors ${
                  on
                    ? "bg-blue-mist font-semibold text-blue-deep"
                    : today
                      ? "font-semibold text-blue-deep ring-1 ring-inset ring-blue hover:bg-paper"
                      : "hover:bg-paper"
                }`}
              >
                {day}
                {on && <span className="absolute bottom-[5px] size-[5px] rounded-full bg-gold" />}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-rule pt-3 text-[.78rem] text-stone">
          <span>
            {markedHere
              ? `${markedHere} ${markedHere === 1 ? "dia marcado" : "dias marcados"} neste mês`
              : "Toque num dia para marcar"}
          </span>
          {markedHere > 0 && (
            <button
              type="button"
              onClick={() => setMarks((cur) => cur.filter((k) => !(k.y === year && k.m === month)))}
              className="rounded-md px-1.5 py-0.5 font-medium text-blue-deep hover:bg-blue-mist"
            >
              Limpar
            </button>
          )}
        </div>
        </div>
      </section>

      {/* Só aparece com pelo menos um dia marcado e o calendário aberto; dá para abrir e fechar. */}
      {sorted.length > 0 && !collapsed && (
        <section aria-label="Dias marcados" className="rounded-xl border border-rule bg-surface">
          <button
            type="button"
            onClick={() => setListOpen(!listOpen)}
            aria-expanded={listOpen}
            aria-controls="dias-marcados"
            className="flex w-full items-center justify-between gap-2 rounded-xl px-4 py-3 text-left"
          >
            <span className="font-display text-[.95rem] font-semibold">Dias marcados</span>
            <span className="flex items-center gap-2">
              <span className="rounded-full bg-blue-mist px-2 py-0.5 text-[.75rem] font-semibold tabular-nums text-blue-deep">
                {sorted.length}
              </span>
              <ChevronDown size={16} className={`text-stone transition-transform ${listOpen ? "" : "-rotate-90"}`} />
            </span>
          </button>

          <ul id="dias-marcados" hidden={!listOpen} className="divide-y divide-rule border-t border-rule">
            {sorted.map((k) => {
              const weekday = WEEKDAYS_SHORT[new Date(k.y, k.m, k.d).getDay()];
              return (
                <li key={keyOf(k)} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span className="min-w-0 text-[.85rem]">
                    <span className="block font-medium">
                      {k.d} de {MONTHS[k.m].toLowerCase()}
                    </span>
                    <span className="text-[.76rem] text-stone">
                      {weekday}, {k.y}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPicked(k.y * 12 + k.m)}
                    className="shrink-0 rounded-[10px] border border-rule px-2.5 py-1.5 text-[.78rem] font-medium text-blue-deep hover:bg-blue-mist"
                  >
                    Ir para o dia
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
