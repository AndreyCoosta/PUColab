"use client";

import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { tagColor } from "@/lib/utils";
import type { ScanStatus } from "@/lib/types";

export function VoteColumn({ id, score, large = false }: { id: string; score: number; large?: boolean }) {
  const vote = useStore((s) => s.vote);
  const showToast = useUI((s) => s.showToast);
  const my = useStore((s) => s.myVotes[id] ?? 0);
  const btn = `flex items-center justify-center rounded-lg ${large ? "size-9" : "size-8"}`;
  const idle = "text-stone-light hover:bg-chip hover:text-ink";

  async function onVote(dir: 1 | -1) {
    const res = await vote(id, dir);
    if (!res.ok) showToast(res.error);
  }

  return (
    <div className={`flex shrink-0 flex-col items-center gap-0.5 ${large ? "w-10 pt-1" : "w-9"}`}>
      <button
        type="button"
        onClick={() => onVote(1)}
        aria-label="Votar a favor"
        className={`${btn} ${my === 1 ? "bg-green-mist text-green-deep" : idle}`}
      >
        <ChevronUp size={large ? 22 : 20} strokeWidth={2.4} />
      </button>
      <span className="font-mono text-[.95rem] font-semibold">{score}</span>
      <button
        type="button"
        onClick={() => onVote(-1)}
        aria-label="Votar contra"
        className={`${btn} ${my === -1 ? "bg-red-mist text-red-deep" : idle}`}
      >
        <ChevronDown size={large ? 22 : 20} strokeWidth={2.4} />
      </button>
    </div>
  );
}

/** Etiqueta da matéria no post: mostra o nome (o código fica no title) e leva à página dela. */
export function SubjectTag({ code, name }: { code: string; name: string }) {
  const resetNav = useUI((s) => s.resetNav);
  return (
    <Link
      href={`/materias/${code}`}
      onClick={resetNav}
      title={code}
      className="max-w-[260px] truncate rounded-md bg-chip px-2 py-[3px] text-[.74rem] font-medium text-stone hover:bg-blue hover:text-white"
    >
      {name}
    </Link>
  );
}

export function TypeTag({ label }: { label: string }) {
  return <span className={`rounded px-2 py-[3px] text-[.72rem] font-medium ${tagColor(label)}`}>{label}</span>;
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
