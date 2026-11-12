"use client";

import Link from "next/link";
import { Bookmark, Download, FileText, Share2 } from "lucide-react";
import { fileUrl, useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { itemHref, timeAgo } from "@/lib/utils";
import type { Item, Material } from "@/lib/types";
import CommentsSection from "@/components/CommentsSection";
import ItemCard from "@/components/ItemCard";
import { CodeTag, EmptyState, TypeTag, VoteColumn } from "@/components/ItemParts";

function MaterialBody({ item }: { item: Material }) {
  return (
    <div className="mb-[18px] rounded-xl border border-rule bg-surface px-[22px] py-5">
      <p className="whitespace-pre-wrap text-[.96rem] leading-[1.7]">{item.description}</p>
      {item.fileName ? (
        <p className="mt-4 flex items-center gap-2 border-t border-rule pt-3 text-[.85rem] text-stone">
          <FileText size={15} className="shrink-0" /> {item.fileName}
        </p>
      ) : (
        <p className="mt-4 border-t border-rule pt-3 text-[.8rem] italic text-stone-light">Este material não tem arquivo anexado.</p>
      )}
    </div>
  );
}

export default function ItemDetail({ id, kind }: { id: string; kind: Item["kind"] }) {
  const items = useStore((s) => s.items);
  const toggleSave = useStore((s) => s.toggleSave);
  const addDownload = useStore((s) => s.addDownload);
  const saved = useStore((s) => s.savedIds.includes(id));
  const { showToast, resetNav } = useUI();

  const item = items.find((i) => i.id === id && i.kind === kind);
  if (!item) return <EmptyState title={kind === "material" ? "Material não encontrado." : "Fórum não encontrado."} />;

  const related = items.filter((i) => i.subjectCode === item.subjectCode && i.id !== id).slice(0, 3);

  async function share() {
    const url = window.location.origin + itemHref(item!);
    try {
      await navigator.clipboard.writeText(url);
      showToast("Link copiado!");
    } catch {
      showToast("Não foi possível copiar o link.");
    }
  }

  function download(m: Material) {
    if (!m.filePath) return;
    window.open(`${fileUrl(m.filePath)}?download=${encodeURIComponent(m.fileName ?? "")}`, "_blank", "noopener");
    addDownload(m.id);
  }

  async function onSave() {
    const res = await toggleSave(id);
    if (!res.ok) showToast(res.error);
  }

  return (
    <>
      <Link
        href={`/materias/${item.subjectCode}`}
        onClick={resetNav}
        className="mb-2.5 inline-block py-1.5 font-mono text-[.85rem] text-stone hover:text-blue-deep"
      >
        ← {item.subjectCode}
      </Link>

      <div className="mb-[18px] flex gap-4">
        <VoteColumn id={item.id} score={item.score} large />
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <CodeTag code={item.subjectCode} />
            <TypeTag label={item.kind === "material" ? item.docType : item.tag} />
          </div>
          <h1 className="mt-1.5 text-[clamp(1.3rem,2.6vw,1.85rem)] font-semibold">{item.title}</h1>
          <p className="mt-2 text-[.85rem] text-stone">
            {item.kind === "material"
              ? [`Enviado por ${item.author}`, timeAgo(item.date), item.pages ? `${item.pages} páginas` : null, `${item.downloads} downloads`]
                  .filter(Boolean)
                  .join(" · ")
              : `${item.author} · ${timeAgo(item.date)}`}
          </p>
        </div>
      </div>

      {item.kind === "material" ? (
        <MaterialBody item={item} />
      ) : (
        <div className="mb-[18px] rounded-xl border border-rule bg-surface px-[22px] py-5">
          <p className="whitespace-pre-wrap text-[.96rem] leading-[1.7]">{item.body}</p>
        </div>
      )}

      <div className="mb-[26px] flex flex-wrap gap-2">
        {item.kind === "material" && item.filePath && (
          <button type="button" onClick={() => download(item)} className="btn btn-primary">
            <Download size={13} /> Baixar
          </button>
        )}
        <button type="button" onClick={onSave} className={`btn btn-ghost ${saved ? "is-saved" : ""}`}>
          <Bookmark size={15} fill={saved ? "currentColor" : "none"} /> {saved ? "Salvo" : "Salvar"}
        </button>
        <button type="button" onClick={share} className="btn btn-ghost">
          <Share2 size={13} /> Compartilhar
        </button>
      </div>

      <CommentsSection key={item.id} item={item} />

      {related.length > 0 && (
        <div className="mt-[30px]">
          <h2 className="mb-3 text-[1.02rem] font-semibold">
            Outros {item.kind === "material" ? "materiais" : "posts"} de {item.subjectCode}
          </h2>
          <div className="overflow-hidden rounded-2xl border border-rule bg-surface divide-y divide-rule">
            {related.map((r) => (
              <ItemCard key={r.id} item={r} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}
