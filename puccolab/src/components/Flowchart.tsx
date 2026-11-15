"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, Plus, RotateCcw, Save, TriangleAlert, Undo2 } from "lucide-react";
import { useAllSubjects, useStore } from "@/store/useStore";
import { hasUnsaved, usePlan, type SaveStatus } from "@/store/usePlan";
import UnsavedDialog from "@/components/UnsavedDialog";
import { PERIOD_OPTIONS } from "@/lib/courses";
import {
  MAX_EXTRAS,
  MAX_UNTIL,
  addExtra,
  removePeriod,
  addPeriod,
  withExtras,
  columns as buildColumns,
  move,
  schedule as buildSchedule,
  setCurrent,
  setDone,
  setMaxCredits,
  freeze,
  problems as findProblems,
  withPin,
  setUntil,
  summarize,
  type Totals,
} from "@/lib/plan";
import ChoiceMenu from "@/components/ChoiceMenu";
import Checkbox from "@/components/Checkbox";
import FlowBoard, { type EdgeMode } from "@/components/FlowBoard";
import FlowDock from "@/components/FlowDock";
import FlowAddDialog from "@/components/FlowAddDialog";
import { EmptyState } from "@/components/ItemParts";

const HIDE_PAST_KEY = "puccolab-fluxograma-ocultar-cursados";
const EDGE_MODE_KEY = "puccolab-fluxograma-setas";
const MANUAL_KEY = "puccolab-fluxograma-sem-correcao";
/** Opções de carga máxima por período, em créditos (30 é o limite da PUC-Rio). */
const LOADS = [30, 28, 24, 20, 16, 12];
const EDGE_MODES: [EdgeMode, string][] = [
  ["all", "Todas"],
  ["direct", "O que tranca direto"],
  ["chain", "Tudo o que tranca"],
  ["none", "Nenhuma"],
];

/**
 * Página do fluxograma: o aluno diz em que período está e até qual quer projetar, marca o
 * que já cursou e move as disciplinas; o plano se reorganiza respeitando os pré-requisitos.
 */
export default function Flowchart() {
  const user = useStore((s) => s.user);
  const mySubjects = useStore((s) => s.mySubjects);
  const { status, courses, course, curriculum: official, plan, history, save, change, undo, reset, saveNow, discard, keepDraft } = usePlan();
  const router = useRouter();
  const dirty = hasUnsaved({ save });

  // ----- Salvar à mão, e aviso antes de perder o que não foi salvo -----
  // `leave`: o que fazer depois que a pessoa escolher salvar ou descartar (trocar de curso, ir a um link).
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [leaveFailed, setLeaveFailed] = useState(false);
  /** Roda `action` já, ou depois do aviso se houver mudança não salva. */
  const guard = useCallback((action: () => void) => {
    if (!hasUnsaved(usePlan.getState())) return action();
    setLeaveFailed(false);
    setLeave(() => action);
  }, []);
  // Salvar exige conta: o visitante vai entrar, e o que montou volta depois do login, para salvar.
  const visitor = !user;
  const loginToSave = useCallback(() => {
    keepDraft();
    setLeave(null);
    router.push("/login?next=%2Ffluxograma");
  }, [keepDraft, router]);
  async function saveAndLeave() {
    if (visitor) return loginToSave();
    setLeaveSaving(true);
    const ok = await saveNow();
    setLeaveSaving(false);
    if (!ok) return setLeaveFailed(true);
    const go = leave;
    setLeave(null);
    go?.();
  }
  function discardAndLeave() {
    discard();
    const go = leave;
    setLeave(null);
    go?.();
  }

  // Links do site (menu, topo, cartões...): com algo não salvo, o clique espera o aviso.
  const guardRef = useRef(guard);
  useEffect(() => {
    guardRef.current = guard;
  });
  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      guardRef.current(() => router.push(url.pathname + url.search + url.hash));
    };
    // Fechar a guia ou recarregar: o navegador mostra o aviso dele (não deixa o site pôr botões).
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty, router]);
  const allSubjects = useAllSubjects();
  const [adding, setAdding] = useState(false);
  // O currículo oficial mais as disciplinas de fora que o aluno acrescentou ao plano.
  const curriculum = useMemo(() => (official && plan ? withExtras(official, plan) : official), [official, plan]);

  // Só o período e as disciplinas de aluno servem de ponto de partida (professor não cursa as dele).
  const isStudent = user?.role === "aluno";
  const userId = user?.id ?? null;
  const userCourse = user?.course ?? null;
  const userPeriod = isStudent ? (user?.period ?? null) : null;
  const enrolled = isStudent ? mySubjects.join(",") : "";
  // "Matérias já cursadas": o fluxograma do curso do aluno marca exatamente estas (e, ao salvar,
  // o que ele marcar ou desmarcar aqui vai para lá).
  const completedRows = useStore((s) => s.completed);
  const completed = isStudent ? completedRows.map((c) => `${c.code}:${c.period ?? ""}`).sort().join(",") : "";
  useEffect(() => {
    const list = (v: string) => (v ? v.split(",") : []);
    const rows = list(completed).map((c) => {
      const [code, period] = c.split(":");
      return { code, period: period ? Number(period) : null };
    });
    void usePlan.getState().open({ userId, course: userCourse, period: userPeriod, enrolled: list(enrolled), completed: rows });
  }, [userId, userCourse, userPeriod, enrolled, completed]);

  const [selected, setSelected] = useState<{ id: string; viaKeyboard: boolean } | null>(null);
  const [hidePast, setHidePast] = useState(() => remembered(HIDE_PAST_KEY));
  const [edgeMode, setEdgeMode] = useState<EdgeMode>(() => {
    try {
      const saved = typeof window !== "undefined" ? localStorage.getItem(EDGE_MODE_KEY) : null;
      return EDGE_MODES.some(([m]) => m === saved) ? (saved as EdgeMode) : "all";
    } catch {
      return "all";
    }
  });

  // Correção automática desligada: nada se move sozinho; o que ficar fora da regra é só apontado.
  const [manual, setManual] = useState(() => remembered(MANUAL_KEY));
  const schedule = useMemo(() => (curriculum && plan ? buildSchedule(curriculum, plan, manual) : null), [curriculum, plan, manual]);
  const problems = useMemo(() => (manual && curriculum && schedule ? findProblems(curriculum, schedule) : {}), [manual, curriculum, schedule]);
  const cols = useMemo(() => (curriculum && plan && schedule ? buildColumns(curriculum, plan, schedule, hidePast) : []), [curriculum, plan, schedule, hidePast]);
  const selectedId = selected && curriculum?.nodes.some((n) => n.id === selected.id) ? selected.id : null;

  // Esc fecha o painel da disciplina; Ctrl+Z desfaz a última mudança (fora de campos de texto).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape" && selectedId) return close(selectedId);
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable=true]");
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        undo();
      }
      // Ctrl+S salva o fluxograma (em vez de salvar a página do navegador); visitante vai entrar.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!hasUnsaved(usePlan.getState())) return;
        if (usePlan.getState().viewer.userId) void saveNow();
        else loginToSave();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selectedId, undo, saveNow, loginToSave]);

  /** Fecha o painel e devolve o foco ao cartão (para quem navega pelo teclado). */
  function close(id: string) {
    setSelected(null);
    card(id)?.focus({ preventScroll: true });
  }

  /** Filtros de exibição, lembrados neste navegador. */
  function toggle(key: string, set: (hidden: boolean) => void, show: boolean) {
    set(!show);
    try {
      localStorage.setItem(key, show ? "0" : "1");
    } catch {
      // armazenamento bloqueado: vale só para esta visita
    }
  }

  if (status === "loading") return <p className="py-10 text-center text-[.9rem] text-stone-light">Carregando o fluxograma…</p>;
  if (status === "error") return <EmptyState title="Não foi possível carregar o fluxograma." sub="Tente recarregar a página." />;

  const header = (
    <div className="mb-4">
      <h1 className="text-[1.75rem] font-normal tracking-[-.01em]">Fluxograma</h1>
      <p className="mt-1 max-w-[720px] text-[.9rem] text-stone">
        {course ? `${course} · ` : ""}
        Monte a sua periodização: diga em que período está, marque o que já cursou, mova as disciplinas e crie mais períodos se precisar. O resto se reorganiza respeitando os pré-requisitos.
      </p>
    </div>
  );

  if (!curriculum || !plan || !schedule || !course) {
    const viewer = usePlan.getState().viewer;
    return (
      <>
        {header}
        <div className="rounded-xl border border-dashed border-rule bg-surface px-5 py-12 text-center">
          <p className="text-stone">{userCourse ? `Ainda não temos o fluxograma de ${userCourse}.` : "Ainda não há fluxograma de nenhum curso."}</p>
          {courses.length > 0 && (
            <>
              <p className="mt-1.5 text-[.85rem] text-stone-light">Por enquanto ele existe para:</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {courses.map((c) => (
                  <button key={c} type="button" onClick={() => void usePlan.getState().open(viewer, c)} className="btn btn-secondary">
                    {c}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </>
    );
  }

  const sum = summarize(curriculum, plan, schedule);
  // Sem correção automática, o que está sem período é escolha do aluno: não vira aviso.
  const beyond = manual ? [] : curriculum.nodes.filter((n) => schedule.at[n.id] > plan.until);
  const end = schedule.end;

  return (
    <>
      {header}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {courses.length > 1 && (
          <ChoiceMenu
            label="Curso"
            align="left"
            options={courses.map((c): [string, string] => [c, c])}
            value={course}
            onChange={(c) =>
              guard(() => {
                setSelected(null);
                void usePlan.getState().open(usePlan.getState().viewer, c);
              })
            }
          />
        )}
        <ChoiceMenu
          label="Estou no"
          align="left"
          options={PERIOD_OPTIONS.map((o): [string, string] => [o.value, o.label])}
          value={String(plan.current)}
          onChange={(v) => change((cur, p) => setCurrent(cur, p, Number(v)))}
        />
        <ChoiceMenu
          label="Carga máxima"
          align="left"
          options={LOADS.map((n): [string, string] => [String(n), `${n} créditos`])}
          value={String(plan.maxCredits ?? 30)}
          onChange={(v) => change((_, p) => setMaxCredits(p, Number(v)))}
        />

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <SaveNote status={save} visitor={visitor} />
          <button
            type="button"
            onClick={() => (visitor ? loginToSave() : void saveNow())}
            disabled={!dirty || save === "saving"}
            title={visitor ? "Para salvar, entre na sua conta (Ctrl+S)" : "Salvar o fluxograma (Ctrl+S)"}
            className="btn btn-primary disabled:cursor-default disabled:opacity-45"
          >
            <Save size={15} /> {visitor ? "Entrar para salvar" : "Salvar"}
          </button>
          <button type="button" onClick={undo} disabled={history.length === 0} title="Desfazer a última mudança (Ctrl+Z)" className="btn btn-ghost disabled:cursor-default disabled:opacity-45">
            <Undo2 size={15} /> Desfazer
          </button>
          <button
            type="button"
            onClick={() => setAdding(true)}
            disabled={Object.keys(plan.extras).length >= MAX_EXTRAS}
            title="Adiciona uma disciplina de fora do currículo do curso"
            className="btn btn-ghost disabled:cursor-default disabled:opacity-45"
          >
            <Plus size={15} /> Disciplina
          </button>
          <button type="button" onClick={reset} title="Volta ao plano padrão do período em que você está" className="btn btn-ghost">
            <RotateCcw size={15} /> Recomeçar
          </button>
        </div>
      </div>

      <section aria-label="Resumo do plano" className="mb-3 rounded-xl border border-rule bg-surface px-4 py-3.5">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <dl className="flex flex-wrap gap-x-8 gap-y-2.5">
            <Stat label="Cursadas" swatch="bg-green" totals={sum.done} />
            <Stat label="Cursando agora" swatch="bg-blue" totals={sum.current} />
            <Stat label="A cursar" swatch="bg-rule" totals={sum.planned} />
          </dl>
          <p className="text-[.86rem] text-stone">
            {end == null ? (
              <strong className="font-semibold text-ink">Você já cursou tudo o que está na grade.</strong>
            ) : (
              <>
                Conclusão prevista: <strong className="font-semibold text-ink">{end}º período</strong>
                {end > official!.periods && ` (${end - official!.periods} além dos ${official!.periods} do currículo)`}
              </>
            )}
          </p>
        </div>
        <ProgressBar done={sum.done.credits} current={sum.current.credits} planned={sum.planned.credits} />
      </section>

      {beyond.length > 0 && end != null && (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-rule bg-surface px-4 py-2.5 text-[.86rem]">
          <TriangleAlert size={16} className="shrink-0 text-gold-deep" aria-hidden />
          <span className="min-w-0 flex-1">
            {beyond.length === 1 ? "1 disciplina fica" : `${beyond.length} disciplinas ficam`} para depois do {plan.until}º período.
          </span>
          {end <= MAX_UNTIL && (
            <button type="button" onClick={() => change((_, p) => setUntil(p, end))} className="btn btn-secondary py-[5px] text-[.82rem]">
              Criar até o {end}º período
            </button>
          )}
        </div>
      )}
      {schedule.stuck.length > 0 && !manual && (
        <div role="alert" className="mb-3 flex items-center gap-3 rounded-xl bg-red-mist px-4 py-2.5 text-[.86rem] text-red-deep">
          <TriangleAlert size={16} className="shrink-0" aria-hidden />
          {schedule.stuck.length === 1 ? "1 disciplina não tem" : `${schedule.stuck.length} disciplinas não têm`} período possível com este plano.
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-[.85rem] text-stone">
        <ChoiceMenu
          label="Setas"
          align="left"
          options={EDGE_MODES}
          value={edgeMode}
          onChange={(mode) => {
            setEdgeMode(mode);
            try {
              localStorage.setItem(EDGE_MODE_KEY, mode);
            } catch {
              // armazenamento bloqueado: vale só para esta visita
            }
          }}
        />
        <Checkbox
          label="Corrigir automaticamente"
          checked={!manual}
          onChange={(auto) => {
            // Ao desligar, tudo fica fixado onde está; ao religar, o plano volta a se ajeitar sozinho.
            if (!auto) change((cur, p) => freeze(cur, p));
            // Religada, as posições fixadas saem: tudo volta a ser encaixado dentro da carga máxima.
            else change((_, p) => ({ ...p, pins: {} }));
            toggle(MANUAL_KEY, setManual, auto);
          }}
        />
        {plan.current > 1 && <Checkbox label="Mostrar períodos já cursados" checked={!hidePast} onChange={(show) => toggle(HIDE_PAST_KEY, setHidePast, show)} />}
      </div>

      {official!.nodes.length === 0 && (
        <div className="mb-3 rounded-xl border border-rule bg-surface px-4 py-3 text-[.86rem] text-stone">
          Ainda não temos a grade de <strong className="font-semibold text-ink">{course}</strong>. Monte o seu fluxograma adicionando as disciplinas pelo botão{" "}
          <strong className="font-semibold text-ink">+ Disciplina</strong> e arrastando cada uma para o período dela.
        </div>
      )}

      <FlowBoard
        curriculum={curriculum}
        plan={plan}
        schedule={schedule}
        columns={cols}
        selected={selectedId}
        onSelect={(id, viaKeyboard = false) => setSelected(id ? { id, viaKeyboard } : null)}
        // soltar num período já cursado marca como cursada naquele período; nos outros, move
        onMove={(id, period) => change((cur, p) => (period < p.current ? setDone(cur, p, id, true, period) : manual && !cur.nodes.find((n) => n.id === id)?.extra ? withPin(cur, p, id, period) : move(cur, p, id, period)))}
        freeMove={manual}
        problems={problems}
        onAddPeriod={plan.until < MAX_UNTIL ? () => change((_, p) => addPeriod(p, manual)) : undefined}
        onRemovePeriod={(period) => change((_, p) => removePeriod(p, period, manual))}
        edgeMode={edgeMode}
      />

      <Legend />
      <p className="mt-3 max-w-[820px] text-[.78rem] leading-relaxed text-stone">
        {curriculum.loose.length > 0 && (
          <>
            Sem período fixo, para encaixar quando quiser: {curriculum.loose.map((g) => `${g.name} (${g.credits} créditos)`).join(", ")}.{" "}
          </>
        )}
        O plano segue a periodização oficial do curso e respeita pré-requisitos, co-requisitos e créditos exigidos. Ele não considera nivelamento de Matemática e de
        Português, equivalências de outros currículos nem a oferta de turmas: confira no sistema da PUC antes da matrícula.
      </p>

      {adding && (
        <FlowAddDialog
          subjects={allSubjects.filter((sub) => !curriculum.nodes.some((n) => n.id === sub.code || n.code === sub.code))}
          onClose={() => setAdding(false)}
          onAdd={(found) => {
            // entra no período atual; dali o aluno arrasta para onde quiser
            change((cur, p) => addExtra(cur, p, { ...found, period: p.current }));
            setAdding(false);
          }}
        />
      )}

      {selectedId && (
        <>
          {/* espaço para rolar a página até os cartões que ficariam atrás do painel */}
          <div aria-hidden className="h-[250px]" />
          <FlowDock
            problem={problems[selectedId]}
            key={selectedId}
            curriculum={curriculum}
            plan={plan}
            schedule={schedule}
            id={selectedId}
            focusOnOpen={selected?.viaKeyboard ?? false}
            onClose={() => close(selectedId)}
            onSelect={(id) => {
              setSelected({ id, viaKeyboard: false });
              card(id)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
            }}
          />
        </>
      )}

      <UnsavedDialog
        open={leave !== null}
        busy={leaveSaving}
        failed={leaveFailed}
        onSave={() => void saveAndLeave()}
        saveLabel={visitor ? "Entrar e salvar" : "Salvar"}
        message={
          visitor
            ? "Você fez mudanças que ainda não foram salvas. Para salvar, entre na sua conta: o que você montou continua aqui depois do login."
            : undefined
        }
        onDiscard={discardAndLeave}
        onCancel={() => setLeave(null)}
      />
    </>
  );
}

function remembered(key: string) {
  try {
    return typeof window !== "undefined" && localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

const card = (id: string) => document.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`);

function Stat({ label, swatch, totals }: { label: string; swatch: string; totals: Totals }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-[.78rem] text-stone">
        <span aria-hidden className={`size-2.5 rounded-[3px] ${swatch}`} />
        {label}
      </dt>
      <dd className="mt-0.5 text-[1.05rem] font-semibold leading-tight">
        {totals.credits} <span className="text-[.8rem] font-normal text-stone">créditos · {totals.count === 1 ? "1 disciplina" : `${totals.count} disciplinas`}</span>
      </dd>
    </div>
  );
}

/** Barra fina com a divisão dos créditos da grade: cursados, em curso e o que falta. */
function ProgressBar({ done, current, planned }: { done: number; current: number; planned: number }) {
  const total = done + current + planned;
  if (total === 0) return null;
  const pct = (n: number) => `${Math.round((n / total) * 100)}%`;
  const parts = [
    { key: "done", credits: done, color: "bg-green" },
    { key: "current", credits: current, color: "bg-blue" },
    { key: "planned", credits: planned, color: "bg-rule" },
  ];
  return (
    <div
      role="img"
      aria-label={`${done} de ${total} créditos cursados (${pct(done)}), ${current} em curso (${pct(current)}) e ${planned} a cursar (${pct(planned)})`}
      className="mt-3 flex h-2 gap-[2px] overflow-hidden rounded-full"
    >
      {parts.map((p) => p.credits > 0 && <span key={p.key} className={p.color} style={{ flexGrow: p.credits, flexBasis: 0 }} />)}
    </div>
  );
}

/** Situação do salvamento, ao lado do botão Salvar. Salvar exige conta. */
function SaveNote({ status, visitor }: { status: SaveStatus; visitor: boolean }) {
  const base = "flex items-center gap-1.5 text-[.8rem] text-stone";
  if (status === "saving") {
    return (
      <span role="status" className={base}>
        <LoaderCircle size={14} className="animate-spin" aria-hidden /> Salvando…
      </span>
    );
  }
  if (status === "dirty") {
    return (
      <span role="status" className={`${base} font-medium text-gold-deep`}>
        <span aria-hidden className="size-2 rounded-full bg-gold" /> Alterações não salvas
      </span>
    );
  }
  if (status === "error") {
    return (
      <span role="alert" className={`${base} text-red-deep`}>
        Não foi possível salvar. Tente de novo.
      </span>
    );
  }
  if (visitor) {
    return (
      <span role="status" className={base}>
        <Link href="/login?next=%2Ffluxograma" className="font-medium text-blue-deep underline">
          Entre na sua conta
        </Link>{" "}
        para salvar o seu fluxograma.
      </span>
    );
  }
  return (
    <span role="status" className={base}>
      <Check size={14} className="text-green-deep" aria-hidden /> Salvo na sua conta
    </span>
  );
}

function Legend() {
  const item = "flex items-center gap-1.5";
  const box = "inline-block h-4 w-6 rounded-[5px] border";
  return (
    <ul aria-label="Legenda" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[.78rem] text-stone">
      <li className={item}>
        <span aria-hidden className="inline-flex h-4 w-6 items-center justify-center rounded-[5px] border border-rule bg-paper">
          <Check size={11} strokeWidth={3} className="text-green-deep" />
        </span>
        Cursada
      </li>
      <li className={item}>
        <span aria-hidden className={`${box} border-rule bg-surface`} /> A cursar
      </li>
      <li className={item}>
        <span aria-hidden className={`${box} border-dashed border-stone-light bg-surface`} /> Optativa ou eletiva
      </li>
      <li className={item}>
        <span aria-hidden className="rounded bg-gold-mist px-1.5 py-[1px] text-[.64rem] font-medium text-gold-deep">
          do 2º
        </span>
        Fora do período recomendado
      </li>
      <li className={item}>
        <span aria-hidden className="rounded bg-purple-mist px-1.5 py-[1px] text-[.64rem] font-medium text-purple-deep">
          extra
        </span>
        Fora do currículo (você adicionou)
      </li>
      <li className={item}>
        <svg aria-hidden width="26" height="10" viewBox="0 0 26 10">
          <path d="M1,5 H21" stroke="var(--color-stone-light)" strokeWidth="1.5" fill="none" />
          <path d="M20,2.6 L24,5 L20,7.4 z" fill="var(--color-stone-light)" stroke="var(--color-stone-light)" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
        Pré-requisito
      </li>
      <li className={item}>
        <svg aria-hidden width="26" height="10" viewBox="0 0 26 10">
          <path d="M1,5 H21" stroke="var(--color-stone-light)" strokeWidth="1.5" strokeDasharray="4 3" fill="none" />
          <path d="M20,2.6 L24,5 L20,7.4 z" fill="var(--color-stone-light)" stroke="var(--color-stone-light)" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
        Co-requisito (antes ou junto)
      </li>
    </ul>
  );
}
