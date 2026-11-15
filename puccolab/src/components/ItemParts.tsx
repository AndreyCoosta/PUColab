"use client";

import Link from "next/link";
import { Award, BadgeCheck, GraduationCap, ChevronDown, ChevronUp } from "lucide-react";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { formatPoints, tagColor } from "@/lib/utils";
import type { Item, ScanStatus } from "@/lib/types";

type VoteSize = "sm" | "md" | "lg";
const VOTE_SIZES: Record<VoteSize, { btn: string; icon: number; score: string }> = {
  sm: { btn: "size-7", icon: 17, score: "text-[.85rem]" }, // comentários
  md: { btn: "size-8", icon: 20, score: "text-[.95rem]" }, // card do feed
  lg: { btn: "size-9", icon: 22, score: "text-[.95rem]" }, // página da publicação
};

/** Seta para cima, placar e seta para baixo; o mesmo visual para publicações e comentários. */
function VoteButtons({
  score,
  my,
  onVote,
  size,
  className,
}: {
  score: number;
  my: number;
  onVote: (dir: 1 | -1) => Promise<{ ok: true } | { ok: false; error: string }>;
  size: VoteSize;
  className: string;
}) {
  const showToast = useUI((s) => s.showToast);
  const s = VOTE_SIZES[size];
  const btn = `flex items-center justify-center rounded-lg ${s.btn}`;
  const idle = "text-stone-light hover:bg-chip hover:text-ink";

  async function vote(dir: 1 | -1) {
    const res = await onVote(dir);
    if (!res.ok) showToast(res.error);
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => vote(1)}
        aria-label="Votar a favor"
        aria-pressed={my === 1}
        className={`${btn} ${my === 1 ? "bg-green-mist text-green-deep" : idle}`}
      >
        <ChevronUp size={s.icon} strokeWidth={2.4} />
      </button>
      <span className={`min-w-[1.5ch] text-center font-mono font-semibold ${s.score}`}>{score}</span>
      <button
        type="button"
        onClick={() => vote(-1)}
        aria-label="Votar contra"
        aria-pressed={my === -1}
        className={`${btn} ${my === -1 ? "bg-red-mist text-red-deep" : idle}`}
      >
        <ChevronDown size={s.icon} strokeWidth={2.4} />
      </button>
    </div>
  );
}

export function VoteColumn({ id, score, large = false }: { id: string; score: number; large?: boolean }) {
  const vote = useStore((s) => s.vote);
  const my = useStore((s) => s.myVotes[id] ?? 0);
  return (
    <VoteButtons
      score={score}
      my={my}
      onVote={(dir) => vote(id, dir)}
      size={large ? "lg" : "md"}
      className={`flex shrink-0 flex-col items-center gap-0.5 ${large ? "w-10 pt-1" : "w-9"}`}
    />
  );
}

/** Votos de um comentário, na horizontal (abaixo do texto). */
export function CommentVotes({ itemId, commentId, score }: { itemId: string; commentId: string; score: number }) {
  const voteComment = useStore((s) => s.voteComment);
  const my = useStore((s) => s.myCommentVotes[commentId] ?? 0);
  return (
    <VoteButtons
      score={score}
      my={my}
      onVote={(dir) => voteComment(itemId, commentId, dir)}
      size="sm"
      className="-ml-1.5 mt-1.5 flex items-center gap-1"
    />
  );
}

/** Etiqueta da matéria no post: mostra o nome (o código fica no title) e leva à página dela. */
export function SubjectTag({ code, name }: { code: string; name: string }) {
  const closeMenu = useUI((s) => s.closeMenu);
  return (
    <Link
      href={`/materias/${code}`}
      onClick={closeMenu}
      title={code}
      className="max-w-[260px] truncate rounded-md bg-chip px-2 py-[3px] text-[.74rem] font-medium text-stone hover:bg-blue hover:text-white"
    >
      {name}
    </Link>
  );
}

/**
 * Símbolo ao lado do nome de quem tem vínculo de professor (posts, materiais e comentários), no
 * lugar dos pontos de honra, que professor não tem (0025). Com o mouse em cima, diz "Professor".
 */
export function ProfessorBadge() {
  return (
    <span className="group/prof relative inline-flex shrink-0 items-center text-blue">
      <GraduationCap size={16} aria-hidden strokeWidth={2.2} />
      <span className="sr-only">Professor</span>
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-70 w-max -translate-x-1/2 translate-y-1 rounded-[10px] bg-[#0b0b10] px-2.5 py-1.5 text-[.78rem] font-semibold text-white opacity-0 shadow-[0_6px_20px_rgb(0_0_0/.35)] transition-[opacity,transform] duration-150 group-hover/prof:translate-y-0 group-hover/prof:opacity-100"
      >
        Professor
      </span>
    </span>
  );
}

/**
 * Selo de verificado nos posts de professor, ao lado do título. Com o mouse em cima, mostra
 * "Enviado por um professor" num balão igual ao dos botões do menu lateral minimizado.
 */
export function VerifiedBadge({ size = 18 }: { size?: number }) {
  return (
    <span className="group/selo relative inline-flex shrink-0 align-[-0.15em] text-blue">
      <BadgeCheck size={size} aria-hidden />
      <span className="sr-only">Enviado por um professor</span>
      <span
        aria-hidden
        className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-70 -translate-x-1 -translate-y-1/2 whitespace-nowrap rounded-[10px] bg-[#0b0b10] px-2.5 py-1.5 text-[.82rem] font-semibold text-white opacity-0 shadow-[0_6px_20px_rgb(0_0_0/.35)] transition-[opacity,transform] duration-150 group-hover/selo:translate-x-0 group-hover/selo:opacity-100"
      >
        Enviado por um professor
      </span>
    </span>
  );
}

/**
 * Pontos de honra ao lado do nome do autor: sobem quando a pessoa posta, comenta e recebe upvote
 * (regras na 0020). Com o mouse em cima, explica o que é.
 */
export function HonorPoints({ points }: { points: number | null }) {
  if (points === null) return null;
  const label = `${points} ${points === 1 ? "ponto" : "pontos"} de honra`;
  return (
    <span className="group/pontos relative inline-flex shrink-0 items-center gap-[3px] rounded-md bg-gold-mist px-1.5 py-[1px] text-[.72rem] font-semibold tabular-nums text-gold-deep">
      <Award size={12} aria-hidden strokeWidth={2.4} />
      <span aria-hidden>{formatPoints(points)}</span>
      <span className="sr-only">{label}</span>
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-70 w-max max-w-[220px] -translate-x-1/2 translate-y-1 rounded-[10px] bg-[#0b0b10] px-2.5 py-1.5 text-center text-[.78rem] font-medium leading-snug text-white opacity-0 shadow-[0_6px_20px_rgb(0_0_0/.35)] transition-[opacity,transform] duration-150 group-hover/pontos:translate-y-0 group-hover/pontos:opacity-100"
      >
        {label}
        <span className="block font-normal text-white/70">Sobem com posts, comentários e upvotes da turma</span>
      </span>
    </span>
  );
}

export function TypeTag({ label }: { label: string }) {
  return <span className={`rounded px-2 py-[3px] text-[.72rem] font-medium ${tagColor(label)}`}>{label}</span>;
}

/** Selos de moderação: publicação de teste (amarelo) e suspensa (vermelho). Só admins e o autor veem. */
export function ModerationBadges({ item }: { item: Pick<Item, "isTest" | "suspended" | "removed"> }) {
  return (
    <>
      {item.isTest && (
        <span className="rounded bg-gold-mist px-2 py-[3px] text-[.72rem] font-semibold text-gold-deep">Teste</span>
      )}
      {item.removed && (
        <span className="rounded bg-red-mist px-2 py-[3px] text-[.72rem] font-semibold text-red-deep">Removida</span>
      )}
      {item.suspended && (
        <span className="rounded bg-red-mist px-2 py-[3px] text-[.72rem] font-semibold text-red-deep">Suspensa</span>
      )}
    </>
  );
}

/** Selo de verificação, só para material que ainda não foi aprovado (quem vê é o autor). */
export function ScanBadge({ status }: { status: ScanStatus }) {
  if (status === "clean") return null;
  return status === "pending" ? (
    <span className="rounded bg-gold-mist px-2 py-[3px] text-[.72rem] font-medium text-gold-deep">Em análise</span>
  ) : (
    <span className="rounded bg-red-mist px-2 py-[3px] text-[.72rem] font-medium text-red-deep">Bloqueado</span>
  );
}

export function EmptyState({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-rule bg-surface px-5 py-15 text-center text-stone">
      <p className="mb-1.5">{title}</p>
      {sub && <p className="text-[.85rem] text-stone-light">{sub}</p>}
    </div>
  );
}
