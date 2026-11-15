"use client";

import Link from "next/link";
import { Bookmark, Download, MessageSquare } from "lucide-react";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { itemHref, timeAgo } from "@/lib/utils";
import type { Item } from "@/lib/types";
import { HonorPoints, ModerationBadges, ProfessorBadge, ScanBadge, SubjectTag, TypeTag, VerifiedBadge, VoteColumn } from "@/components/ItemParts";
import { plainRefs } from "@/lib/refs";

export default function ItemCard({ item }: { item: Item }) {
  const toggleSave = useStore((s) => s.toggleSave);
  const saved = useStore((s) => s.savedIds.includes(item.id));
  const showToast = useUI((s) => s.showToast);
  const isMaterial = item.kind === "material";
  // no resumo, referências a outras publicações aparecem só com o título
  const text = plainRefs(isMaterial ? item.description : item.body);
  const snippet = text.length > 140 ? text.slice(0, 140) + "…" : text;

  return (
    <div className="flex animate-fade-up gap-3 rounded-2xl border border-rule bg-surface p-4 transition-colors hover:border-stone-light/50 min-[761px]:gap-4 min-[761px]:px-5 min-[761px]:py-5">
      <VoteColumn id={item.id} score={item.score} />

      <div className="min-w-0 flex-1">
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <SubjectTag code={item.subjectCode} name={item.subjectName} />
          <TypeTag label={isMaterial ? item.docType : item.tag} />
          {isMaterial && <ScanBadge status={item.scanStatus} />}
          <ModerationBadges item={item} />
        </div>

        <Link href={itemHref(item)} className="group mb-2 mt-0.5 block">
          <h3 className="text-[1.2rem] font-semibold leading-snug group-hover:text-blue-deep group-hover:underline">
            {item.title}
            {item.authorIsProfessor && (
              <>
                {" "}
                <VerifiedBadge />
              </>
            )}
          </h3>
          <p className="mt-1.5 text-[.95rem] leading-relaxed text-stone">{snippet}</p>
        </Link>

        {/* Informações quebram entre si se faltar espaço; o botão de salvar fica sempre na mesma linha. */}
        <div className="mt-2 flex items-center gap-2 text-[.84rem] text-stone-light">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5">
            {item.author}
            {item.authorIsProfessor && <ProfessorBadge />}
            <HonorPoints points={item.authorPoints} />
          </span>
          <span className="opacity-70">·</span>
          <span>{timeAgo(item.date)}</span>
          <span className="opacity-70">·</span>
          <span className="inline-flex items-center gap-[3px]">
            <MessageSquare size={15} className="opacity-80" />
            {item.commentCount}
          </span>
          {isMaterial && (
            <>
              <span className="opacity-70">·</span>
              <span className="inline-flex items-center gap-[3px]">
                <Download size={15} className="opacity-80" />
                {item.downloads}
              </span>
            </>
          )}
          </div>
          <button
            type="button"
            onClick={async () => {
              const res = await toggleSave(item.id);
              if (!res.ok) showToast(res.error);
            }}
            aria-label={saved ? "Remover dos salvos" : "Salvar"}
            className={`flex size-9 shrink-0 items-center justify-center rounded-lg hover:bg-chip ${saved ? "text-gold-deep" : "text-stone-light hover:text-ink"}`}
          >
            <Bookmark size={20} fill={saved ? "currentColor" : "none"} />
          </button>
        </div>
      </div>
    </div>
  );
}
