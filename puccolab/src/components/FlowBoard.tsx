"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import {
  columnOf,
  dropTargets,
  edges as allEdges,
  related,
  type Column,
  type Curriculum,
  type Edge,
  type FlowNode,
  type PlanState,
  type Schedule,
} from "@/lib/plan";

type Rect = { x: number; y: number; w: number; h: number };
type Tone = "idle" | "faint" | "before" | "after";

/** Largura mínima e máxima de uma coluna e o vão entre elas (por onde passam as setas). */
const COL_MIN = 120;
const COL_MAX = 196;
const COL_GAP = 24;
/** Largura do retângulo que cria mais um período. */
const ADD_WIDTH = 52;

const TONES: Record<Tone, { stroke: string; opacity: number; width: number }> = {
  idle: { stroke: "var(--color-stone-light)", opacity: 0.3, width: 1 },
  faint: { stroke: "var(--color-stone-light)", opacity: 0.1, width: 1 },
  before: { stroke: "var(--color-blue)", opacity: 1, width: 1.75 },
  after: { stroke: "var(--color-purple)", opacity: 1, width: 1.75 },
};

/** Etiqueta do cartão quando a disciplina está fora do período que o currículo recomenda. */
function tagOf(node: FlowNode, plan: PlanState, s: Schedule) {
  const tones = {
    late: "bg-gold-mist text-gold-deep",
    early: "bg-blue-mist text-blue-deep",
    when: "bg-chip text-stone",
    extra: "bg-purple-mist text-purple-deep",
  };
  const at = s.at[node.id];
  if (s.done.has(node.id) && node.extra)
    return { text: "extra", tone: tones.extra, title: node.auto ? "Fora do currículo do curso (das suas matérias já cursadas)" : "Fora do currículo do curso (você adicionou)" };
  if (s.done.has(node.id)) return (columnOf(node, plan, s) ?? 0) < node.period ? { text: `do ${node.period}º`, tone: tones.early, title: "Cursada antes do período recomendado" } : null;
  if (at == null) return { text: "sem período", tone: tones.when, title: "Ainda sem período: arraste para um" };
  if (at > plan.until) return { text: `${at}º período`, tone: tones.when, title: `Fica para o ${at}º período` };
  if (node.extra) return { text: "extra", tone: tones.extra, title: "Fora do currículo do curso (você adicionou)" };
  if (at > node.period) return { text: `do ${node.period}º`, tone: tones.late, title: `Pendente: o currículo recomenda o ${node.period}º período` };
  if (at < node.period) return { text: `do ${node.period}º`, tone: tones.early, title: `Adiantada: o currículo recomenda o ${node.period}º período` };
  return null;
}

function statusText(node: FlowNode, plan: PlanState, s: Schedule) {
  if (s.done.has(node.id)) return "cursada";
  const at = s.at[node.id];
  if (at == null) return "sem período possível";
  if (at === plan.current) return "cursando agora";
  return `planejada para o ${at}º período`;
}

/** O conteúdo do cartão; o mesmo no quadro e no cartão que acompanha o mouse ao arrastar. */
function CardFace({ node, done, tag }: { node: FlowNode; done: boolean; tag: ReturnType<typeof tagOf> }) {
  return (
    <>
      <span className="flex items-center justify-between gap-1.5">
        <span className="shrink-0 font-mono text-[.68rem] font-medium tracking-[.01em] text-stone">{node.code}</span>
        <span className="flex min-w-0 items-center gap-1 whitespace-nowrap text-[.66rem] text-stone-light">
          {node.credits > 0 && <span>{node.credits} cr</span>}
          {done && <Check size={12} strokeWidth={3} className="text-green-deep" aria-hidden />}
        </span>
      </span>
      <span className="mt-0.5 line-clamp-4 text-[.8rem] font-medium leading-[1.25]">{node.name}</span>
      {tag && (
        <span title={tag.title} className={`mt-1 inline-block rounded px-1.5 py-[1px] text-[.64rem] font-medium ${tag.tone}`}>
          {tag.text}
        </span>
      )}
    </>
  );
}

function columnTitle(col: Column, plan: PlanState) {
  if (col.kind === "beyond") return `Depois do ${plan.until}º`;
  return col.period === 0 ? "Antes do 1º" : `${col.period}º período`;
}

/** `from`: a coluna de onde o cartão saiu (soltar nela de novo não muda nada). */
type Drag = { id: string; width: number; from: number | null; over: number | null; targets: Record<number, string | null> };
type Press = { id: string; x: number; y: number; grabX: number; grabY: number; width: number; touch: boolean };
/** No toque, segurar o dedo parado por este tempo (ms) começa a arrastar; antes disso, mexer é rolar a tela. */
const HOLD = 320;

export type EdgeMode = "all" | "direct" | "chain" | "none";

type Props = {
  curriculum: Curriculum;
  plan: PlanState;
  schedule: Schedule;
  columns: Column[];
  selected: string | null;
  /** viaKeyboard: a seleção veio do teclado (o painel da disciplina recebe o foco). */
  onSelect: (id: string | null, viaKeyboard?: boolean) => void;
  onMove: (id: string, period: number) => void;
  /** Cria mais um período depois do último; ausente quando já está no limite. */
  onAddPeriod?: () => void;
  /** Apaga um período à frente do atual (os seguintes descem um número). */
  onRemovePeriod: (period: number) => void;
  /**
   * Quais setas aparecem: todas; só as da disciplina em foco para o que ela tranca
   * diretamente ("direct") ou para tudo o que ela tranca em cadeia ("chain"); ou nenhuma.
   */
  edgeMode: EdgeMode;
  /** Correção automática desligada: qualquer período à frente aceita a disciplina. */
  freeMove: boolean;
  /** Disciplinas fora da regra (sem correção automática), com o motivo. */
  problems: Record<string, string>;
};

/**
 * O quadro do fluxograma: uma coluna por período, um cartão por disciplina e as setas dos
 * pré-requisitos por trás. Passar o mouse (ou selecionar) destaca a cadeia da disciplina:
 * o que ela exige, em azul, e o que ela libera, em roxo. O cartão pode ser arrastado (no toque, segurando o dedo nele)
 * para outro período; os períodos que não respeitam os pré-requisitos avisam o motivo.
 */
export default function FlowBoard({ curriculum, plan, schedule: s, columns, selected, onSelect, onMove, onAddPeriod, onRemovePeriod, edgeMode, freeMove, problems }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [rects, setRects] = useState<Map<string, Rect>>(new Map());
  const [drag, setDrag] = useState<Drag | null>(null);

  const byId = useMemo(() => new Map(curriculum.nodes.map((n) => [n.id, n])), [curriculum]);
  const edgeList = useMemo(() => allEdges(curriculum), [curriculum]);
  // Muda quando algum cartão troca de lugar: é o gatilho para medir e animar.
  const layout = columns.map((c) => `${c.period}:${c.ids.join(",")}`).join("|");

  // ---------- Posição dos cartões (para as setas e para a animação) ----------
  const lastRects = useRef<Map<string, Rect>>(new Map());
  const measure = useCallback(() => {
    const inner = innerRef.current;
    const next = new Map<string, Rect>();
    if (!inner) return next;
    inner.querySelectorAll<HTMLElement>("[data-node]").forEach((el) => {
      // offsetLeft/Top ignoram a animação em andamento: é sempre a posição final.
      let x = 0;
      let y = 0;
      for (let node: HTMLElement | null = el; node && node !== inner; node = node.offsetParent as HTMLElement | null) {
        x += node.offsetLeft;
        y += node.offsetTop;
      }
      next.set(el.dataset.node!, { x, y, w: el.offsetWidth, h: el.offsetHeight });
    });
    lastRects.current = next;
    setRects((prev) => (sameRects(prev, next) ? prev : next));
    return next;
  }, []);

  // Cartão que mudou de lugar desliza da posição antiga para a nova (o resto do plano se
  // reorganiza sozinho, e sem a animação não dá para ver o que mudou).
  useLayoutEffect(() => {
    const before = lastRects.current;
    const after = measure();
    const inner = innerRef.current;
    if (!inner || !before.size || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    inner.querySelectorAll<HTMLElement>("[data-node]").forEach((el) => {
      const a = before.get(el.dataset.node!);
      const b = after.get(el.dataset.node!);
      if (!b || typeof el.animate !== "function") return;
      if (!a) return void el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(.2,.75,.25,1)" });
    });
  }, [layout, measure]);

  // A largura da página (ou a fonte, ao carregar) muda o tamanho dos cartões: mede de novo.
  useEffect(() => {
    const inner = innerRef.current;
    if (!inner || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(inner);
    return () => ro.disconnect();
  }, [measure]);

  // Ao abrir (e ao mudar o período atual), o quadro rola até o período atual ficar à vista.
  const currentPeriod = plan.current;
  useEffect(() => {
    const scroller = scrollRef.current;
    const col = innerRef.current?.querySelector<HTMLElement>('[data-kind="current"]');
    if (!scroller || !col || scroller.scrollWidth <= scroller.clientWidth) return;
    const left = col.offsetLeft - 24;
    if (left > scroller.scrollLeft + scroller.clientWidth - col.offsetWidth - 48 || left < scroller.scrollLeft) scroller.scrollLeft = Math.max(0, left - col.offsetWidth);
  }, [currentPeriod]);

  // ---------- Destaque da cadeia ----------
  const active = drag?.id ?? hovered ?? selected;
  const chain = useMemo(() => {
    if (!active || !byId.has(active)) return null;
    const all = related(curriculum, active);
    // Nos filtros "o que ela tranca", o destaque acompanha as setas: só para frente.
    if (edgeMode === "chain") return { before: new Set<string>(), after: all.after };
    if (edgeMode === "direct") return { before: new Set<string>(), after: new Set(curriculum.nodes.filter((n) => n.pre.includes(active) || n.co.includes(active)).map((n) => n.id)) };
    return all;
  }, [active, byId, curriculum, edgeMode]);
  const roleOf = (id: string): "self" | "before" | "after" | "other" | null => {
    if (!chain || !active) return null;
    if (id === active) return "self";
    if (chain.before.has(id)) return "before";
    return chain.after.has(id) ? "after" : "other";
  };

  const lines = useMemo(() => {
    if (edgeMode === "all") return drawEdges(edgeList, rects);
    if (edgeMode === "none" || !chain || !active) return [];
    if (edgeMode === "chain") return drawEdges(edgeList.filter((e) => (e.from === active || chain.after.has(e.from)) && chain.after.has(e.to)), rects);
    // direto: uma seta da disciplina para cada uma que a exige (mesmo as que a lista geral omite por serem redundantes)
    const direct = curriculum.nodes.filter((n) => chain.after.has(n.id)).map((n): Edge => ({ from: active, to: n.id, kind: n.pre.includes(active) ? "pre" : "co" }));
    return drawEdges(direct, rects);
  }, [edgeMode, edgeList, rects, chain, active, curriculum]);
  const toneOf = (e: Edge): Tone => {
    if (!chain || !active) return "idle";
    const inBefore = (id: string) => id === active || chain.before.has(id);
    const inAfter = (id: string) => id === active || chain.after.has(id);
    if (inBefore(e.from) && inBefore(e.to)) return "before";
    return inAfter(e.from) && inAfter(e.to) ? "after" : "faint";
  };

  // ---------- Arrastar (mouse e caneta: basta puxar; toque: segurar o dedo no cartão e então puxar) ----------
  const press = useRef<Press | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const justDragged = useRef(false);
  const scrollTimer = useRef<number | null>(null);

  const setDragState = useCallback((next: Drag | null) => {
    dragRef.current = next;
    setDrag(next);
  }, []);

  /** Período da coluna sob o ponteiro (só as que aceitam a disciplina arrastada entram em `targets`). */
  const periodAt = useCallback((x: number) => {
    for (const el of innerRef.current?.querySelectorAll<HTMLElement>("[data-period]") ?? []) {
      const r = el.getBoundingClientRect();
      if (x >= r.left - COL_GAP / 2 && x < r.right + COL_GAP / 2) return Number(el.dataset.period);
    }
    return null;
  }, []);

  const follow = useCallback(() => {
    const d = dragRef.current;
    const p = press.current;
    if (!d || !p) return;
    const { x, y } = pointer.current;
    if (ghostRef.current) ghostRef.current.style.transform = `translate3d(${x - p.grabX}px, ${y - p.grabY}px, 0) rotate(1.5deg)`;
    const period = periodAt(x);
    const over = period != null && period in d.targets ? period : null;
    if (over !== d.over) setDragState({ ...d, over });
  }, [periodAt, setDragState]);

  const stopScroll = useCallback(() => {
    if (scrollTimer.current != null) cancelAnimationFrame(scrollTimer.current);
    scrollTimer.current = null;
  }, []);

  /** Perto da borda do quadro, ele rola sozinho enquanto a disciplina é arrastada. */
  const autoScroll = useCallback(() => {
    stopScroll();
    const tick = () => {
      const scroller = scrollRef.current;
      if (!scroller || !dragRef.current) return;
      const r = scroller.getBoundingClientRect();
      const { x } = pointer.current;
      const speed = x < r.left + 56 ? -14 : x > r.right - 56 ? 14 : 0;
      if (speed) {
        scroller.scrollLeft += speed;
        follow();
      }
      scrollTimer.current = requestAnimationFrame(tick);
    };
    scrollTimer.current = requestAnimationFrame(tick);
  }, [follow, stopScroll]);

  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(holdTimer.current), []);
  // Com um cartão no dedo, mexer não pode rolar a página: o navegador só obedece a um
  // touchmove não passivo, que o React não registra.
  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const block = (e: TouchEvent) => dragRef.current && e.cancelable && e.preventDefault();
    inner.addEventListener("touchmove", block, { passive: false });
    return () => inner.removeEventListener("touchmove", block);
  }, []);

  const endDrag = useCallback(
    (drop: boolean) => {
      const d = dragRef.current;
      press.current = null;
      clearTimeout(holdTimer.current);
      stopScroll();
      if (!d) return;
      // O clique que o navegador dispara ao soltar não deve selecionar o cartão.
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 0);
      setDragState(null);
      if (drop && d.over != null && d.targets[d.over] === null && d.over !== d.from) onMove(d.id, d.over);
    },
    [onMove, setDragState, stopScroll],
  );

  // Esc cancela o arraste.
  useEffect(() => {
    if (!drag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); // não fecha também o painel da disciplina
      endDrag(false);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [drag, endDrag]);
  useEffect(() => stopScroll, [stopScroll]);

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>, id: string) {
    justDragged.current = false;
    if (e.button !== 0) return;
    const touch = e.pointerType === "touch";
    const r = e.currentTarget.getBoundingClientRect();
    press.current = { id, x: e.clientX, y: e.clientY, grabX: e.clientX - r.left, grabY: e.clientY - r.top, width: r.width, touch };
    pointer.current = { x: e.clientX, y: e.clientY };
    if (!touch) return void e.currentTarget.setPointerCapture(e.pointerId);
    // Toque: o arraste começa depois de segurar o dedo parado (o navegador já entrega ao cartão os movimentos do dedo).
    clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => {
      if (press.current?.id !== id || dragRef.current) return;
      navigator.vibrate?.(12);
      beginDrag(press.current);
    }, HOLD);
  }

  function beginDrag(p: Press) {
    setHovered(null);
    // Além dos períodos à frente, aceita os já cursados: soltar num deles marca a disciplina como
    // cursada naquele período (a já cursada muda de período).
    const past = Object.fromEntries(Array.from({ length: plan.current - 1 }, (_, i) => [i + 1, null]));
    const from = columns.find((c) => c.ids.includes(p.id))?.period ?? null;
    setDragState({ id: p.id, width: p.width, from, over: null, targets: { ...past, ...(freeMove ? Object.fromEntries(Array.from({ length: plan.until - plan.current + 1 }, (_, i) => [plan.current + i, null])) : dropTargets(curriculum, plan, p.id)) } });
    autoScroll();
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const p = press.current;
    if (!p) return;
    pointer.current = { x: e.clientX, y: e.clientY };
    if (!dragRef.current) {
      const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (p.touch) {
        // dedo andou antes do tempo de segurar: é rolagem, não arraste
        if (moved > 8) {
          clearTimeout(holdTimer.current);
          press.current = null;
        }
        return;
      }
      if (moved < 6) return; // ainda é um clique
      beginDrag(p);
      return;
    }
    follow();
  }

  // O cartão fantasma só existe depois do primeiro render do arraste: posiciona assim que aparece.
  useLayoutEffect(() => {
    if (drag) follow();
  }, [drag, follow]);

  function onClick(e: React.MouseEvent, id: string) {
    if (justDragged.current) return void (justDragged.current = false);
    onSelect(selected === id ? null : id, e.detail === 0);
  }

  // ---------- Arrastar o fundo: move o quadro (e a página, na vertical) ----------
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [panning, setPanning] = useState(false);
  function onPanDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "touch" || e.button !== 0 || (e.target as HTMLElement).closest("[data-node], button")) return;
    pan.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: window.scrollY };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPanMove(e: React.PointerEvent<HTMLDivElement>) {
    const p = pan.current;
    if (!p) return;
    if (!panning && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) return;
    if (!panning) setPanning(true);
    e.currentTarget.scrollLeft = p.left - (e.clientX - p.x);
    window.scrollTo({ top: p.top - (e.clientY - p.y) });
  }
  function onPanEnd() {
    pan.current = null;
    setPanning(false);
  }

  const dragNode = drag ? byId.get(drag.id) : undefined;
  // O retângulo "+" (criar período) fica logo depois do último período, antes da coluna "depois".
  const lastPeriod = columns.filter((c) => c.kind !== "beyond").at(-1);
  const template = columns.flatMap((c) => [`minmax(0, ${COL_MAX}px)`, ...(onAddPeriod && c === lastPeriod ? [`${ADD_WIDTH}px`] : [])]);
  const minWidth = columns.length * COL_MIN + (template.length - 1) * COL_GAP + (template.length - columns.length) * ADD_WIDTH;

  return (
    // Sangra até a borda da área de conteúdo: a rolagem horizontal usa a largura toda.
    <div
      ref={scrollRef}
      onPointerDown={onPanDown}
      onPointerMove={onPanMove}
      onPointerUp={onPanEnd}
      onPointerCancel={onPanEnd}
      className={`-mx-4 overflow-x-auto px-4 pb-2 min-[761px]:-mx-8 min-[761px]:px-8 ${panning ? "cursor-grabbing select-none" : "cursor-grab"}`}
    >
      <div
        ref={innerRef}
        className={`relative grid w-full items-stretch ${drag ? "cursor-grabbing select-none" : ""}`}
        style={{ minWidth, columnGap: COL_GAP, gridTemplateColumns: template.join(" ") }}
      >
        <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
          <defs>
            {(Object.keys(TONES) as Tone[]).map((tone) => (
              <marker key={tone} id={`flow-arrow-${tone}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6.5" markerHeight="6.5" orient="auto">
                <path d="M1.6,1.9 L6.2,4 L1.6,6.1 z" fill={TONES[tone].stroke} stroke={TONES[tone].stroke} strokeWidth="1.6" strokeLinejoin="round" />
              </marker>
            ))}
          </defs>
          {/* key: as setas reaparecem suavemente quando os cartões mudam de lugar */}
          <g key={layout} className="flow-edges">
            {(["faint", "idle", "after", "before"] as Tone[]).flatMap((tone) =>
              lines
                .filter((l) => toneOf(l.edge) === tone)
                .map((l) => (
                  <path
                    key={`${l.edge.from}>${l.edge.to}`}
                    d={l.d}
                    fill="none"
                    stroke={TONES[tone].stroke}
                    strokeOpacity={TONES[tone].opacity}
                    strokeWidth={TONES[tone].width}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={l.edge.kind === "co" ? "4 3.5" : undefined}
                    markerEnd={`url(#flow-arrow-${tone})`}
                  />
                )),
            )}
          </g>
        </svg>

        {columns.flatMap((col) => {
          const reason = drag ? drag.targets[col.period] : undefined;
          const accepts = drag != null && reason === null;
          const over = drag?.over === col.period;
          const limit = plan.maxCredits;
          const heavy = (col.kind === "current" || col.kind === "future") && limit != null && col.credits > limit;
          const label = col.kind === "past" ? (col.period === 0 ? "Aproveitadas" : "Cursado") : col.kind === "current" ? "Cursando" : col.kind === "beyond" ? "Sem período criado" : "Planejado";
          const addTile = onAddPeriod && col === lastPeriod && (
            <button
              key="add"
              type="button"
              onClick={onAddPeriod}
              aria-label={`Criar o ${plan.until + 1}º período`}
              title={`Criar o ${plan.until + 1}º período`}
              className="relative z-10 flex min-h-40 cursor-pointer items-center justify-center rounded-xl border border-dashed border-rule text-stone-light transition-colors hover:border-blue hover:bg-blue-mist hover:text-blue-deep"
            >
              <Plus size={20} />
            </button>
          );
          return [
            // Sem "position": o fundo da coluna fica atrás das setas, e só os cartões na frente delas.
            <div
              key={col.period}
              role="group"
              data-period={col.kind === "beyond" ? undefined : col.period}
              data-kind={col.kind}
              aria-label={`${columnTitle(col, plan)}, ${label.toLowerCase()}, ${col.credits} créditos`}
              className={`flex min-w-0 flex-col rounded-xl px-1.5 pb-2 pt-1.5 transition-[background-color,box-shadow,opacity] duration-150 ${
                over && accepts
                  ? "bg-blue-mist ring-2 ring-inset ring-blue"
                  : accepts
                    ? "ring-1 ring-inset ring-blue/45"
                    : heavy
                      ? "bg-red-mist ring-1 ring-inset ring-red"
                      : col.kind === "current"
                        ? "bg-blue-mist"
                        : ""
              } ${drag && !accepts ? "opacity-55" : ""}`}
            >
              <header className="px-1 pb-2">
                <div className="flex items-center justify-between gap-1">
                  <h2 className={`text-[.86rem] font-semibold leading-tight ${col.kind === "current" ? "text-blue-deep" : col.kind === "past" ? "text-stone" : ""}`}>
                    {columnTitle(col, plan)}
                  </h2>
                  {col.kind === "future" && !drag && (
                    <button
                      type="button"
                      onClick={() => onRemovePeriod(col.period)}
                      aria-label={`Apagar o ${col.period}º período`}
                      title={`Apagar o ${col.period}º período${col.ids.length ? " (as disciplinas dele são encaixadas nos outros)" : ""}`}
                      className="-my-1 -mr-1 cursor-pointer rounded-md p-1 text-stone-light hover:bg-chip hover:text-ink"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                {/* rótulo curto: cabe em uma linha na coluna mais estreita, e os cartões começam alinhados */}
                <p className={`mt-0.5 truncate text-[.7rem] leading-tight ${heavy ? "font-medium text-red-deep" : col.kind === "current" ? "text-blue-deep" : "text-stone"}`}>
                  {heavy ? `${col.credits} cr · limite: ${limit}` : `${label} · ${col.credits} cr`}
                </p>
              </header>

              {heavy && !drag && <p role="alert" className="mb-2 rounded-lg bg-surface px-2 py-1.5 text-[.68rem] font-medium leading-snug text-red-deep">Ultrapassou o limite de {limit} créditos.</p>}
              {drag && reason && <p className="mb-2 rounded-lg bg-red-mist px-2 py-1.5 text-[.68rem] leading-snug text-red-deep">{reason}</p>}

              <ul className="flex flex-1 flex-col gap-2">
                {col.ids.map((id) => {
                  const node = byId.get(id)!;
                  const done = s.done.has(id);
                  const role = roleOf(id);
                  const isSelected = selected === id;
                  const tag = tagOf(node, plan, s);
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        data-node={id}
                        aria-pressed={isSelected}
                        aria-label={`${node.group ? node.name : `${node.code}, ${node.name}`}, ${node.credits} créditos, ${statusText(node, plan, s)}`}
                        title={problems[id] ? `${node.name} — ${problems[id]}` : node.name}
                        onClick={(e) => onClick(e, id)}
                        // segurar o dedo abriria o menu do navegador no meio do arraste
                        onContextMenu={(e) => (press.current?.touch || dragRef.current) && e.preventDefault()}
                        onPointerDown={(e) => onPointerDown(e, id)}
                        onPointerMove={onPointerMove}
                        onPointerUp={() => endDrag(true)}
                        onPointerCancel={() => endDrag(false)}
                        onPointerEnter={(e) => e.pointerType === "mouse" && !dragRef.current && setHovered(id)}
                        onPointerLeave={() => setHovered((h) => (h === id ? null : h))}
                        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHovered(id)}
                        onBlur={() => setHovered((h) => (h === id ? null : h))}
                        className={`relative z-10 block w-full cursor-grab select-none rounded-[10px] [-webkit-touch-callout:none] border px-2.5 py-2 text-left transition-[border-color,background-color,opacity,box-shadow] duration-150 ${
                          node.group ? "border-dashed" : ""
                        } ${
                          role === "self" || isSelected
                            ? "border-blue bg-surface shadow-card ring-1 ring-blue"
                            : role === "before"
                              ? "border-blue/70 bg-blue-mist"
                              : role === "after"
                                ? "border-purple/70 bg-purple-mist"
                                : problems[id]
                                  ? "border-red bg-red-mist"
                                  : done
                                    ? "border-rule bg-paper hover:border-stone-light"
                                  : "border-rule bg-surface hover:border-stone-light"
                        } ${done && role !== "self" && !isSelected ? "text-stone" : "text-ink"} ${role === "other" && !isSelected ? "opacity-45" : ""} ${
                          drag?.id === id ? "opacity-30" : ""
                        }`}
                      >
                        <CardFace node={node} done={done} tag={tag} />
                      </button>
                    </li>
                  );
                })}
                {col.ids.length === 0 && (
                  <li className="rounded-[10px] border border-dashed border-rule px-2 py-4 text-center text-[.72rem] text-stone-light">
                    {drag && accepts ? "Solte aqui" : "Nada neste período"}
                  </li>
                )}
              </ul>
            </div>,
            addTile,
          ];
        })}
      </div>

      {drag && dragNode && (
        <div
          ref={ghostRef}
          aria-hidden
          className="pointer-events-none fixed left-0 top-0 z-[250] rounded-[10px] border border-blue bg-surface px-2.5 py-2 text-ink shadow-card"
          style={{ width: drag.width }}
        >
          <CardFace node={dragNode} done={false} tag={null} />
        </div>
      )}
    </div>
  );
}

/**
 * O quanto a curva se alonga na horizontal antes de virar. Metade da distância dá um "S"
 * simétrico; o desnível soma um pouco mais, para a seta entre cartões de alturas bem
 * diferentes fazer uma curva redonda em vez de quase uma reta inclinada.
 */
function roundness(dx: number, dy: number) {
  return Math.max(14, dx * 0.5) + Math.min(Math.abs(dy), 220) * 0.14;
}

function sameRects(a: Map<string, Rect>, b: Map<string, Rect>) {
  if (a.size !== b.size) return false;
  for (const [id, r] of a) {
    const o = b.get(id);
    if (!o || o.x !== r.x || o.y !== r.y || o.w !== r.w || o.h !== r.h) return false;
  }
  return true;
}

/**
 * O traçado das setas. Cada cartão distribui as pontas ao longo da borda (em vez de juntar
 * todas no meio), na ordem em que os vizinhos aparecem, para as linhas não se embolarem.
 */
function drawEdges(list: Edge[], rects: Map<string, Rect>) {
  const shown = list.filter((e) => rects.has(e.from) && rects.has(e.to));
  const mid = (id: string) => rects.get(id)!.y + rects.get(id)!.h / 2;
  const outs = new Map<string, Edge[]>();
  const ins = new Map<string, Edge[]>();
  for (const e of shown) {
    outs.set(e.from, [...(outs.get(e.from) ?? []), e]);
    ins.set(e.to, [...(ins.get(e.to) ?? []), e]);
  }
  outs.forEach((l) => l.sort((a, b) => mid(a.to) - mid(b.to)));
  ins.forEach((l) => l.sort((a, b) => mid(a.from) - mid(b.from)));
  const port = (edgesAt: Edge[], e: Edge, r: Rect) => {
    const step = Math.min(7, (r.h - 16) / Math.max(1, edgesAt.length - 1));
    return r.y + r.h / 2 + (edgesAt.indexOf(e) - (edgesAt.length - 1) / 2) * step;
  };

  return shown.map((e) => {
    const a = rects.get(e.from)!;
    const b = rects.get(e.to)!;
    const y1 = port(outs.get(e.from)!, e, a);
    const y2 = port(ins.get(e.to)!, e, b);
    let d: string;
    if (b.x >= a.x + a.w) {
      // da direita do pré-requisito até a esquerda de quem depende dele
      const x1 = a.x + a.w;
      const x2 = b.x - 1.5;
      const bend = roundness(x2 - x1, y2 - y1);
      d = `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`;
    } else if (b.x + b.w <= a.x) {
      // quem depende ficou à esquerda (só acontece com disciplina já cursada fora de ordem)
      const x1 = a.x;
      const x2 = b.x + b.w + 1.5;
      const bend = roundness(x1 - x2, y2 - y1);
      d = `M${x1},${y1} C${x1 - bend},${y1} ${x2 + bend},${y2} ${x2},${y2}`;
    } else {
      // mesma coluna (co-requisito): contorna pela esquerda dos cartões
      const x = Math.min(a.x, b.x);
      d = `M${a.x},${y1} C${x - 15},${y1} ${x - 15},${y2} ${b.x - 1.5},${y2}`;
    }
    return { edge: e, d };
  });
}
