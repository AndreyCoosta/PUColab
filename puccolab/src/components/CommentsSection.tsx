"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { itemHref, timeAgo } from "@/lib/utils";
import type { Item } from "@/lib/types";

export default function CommentsSection({ item }: { item: Item }) {
  const user = useStore((s) => s.user);
  const addComment = useStore((s) => s.addComment);
  const showToast = useUI((s) => s.showToast);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    const res = await addComment(item.id, text);
    setSending(false);
    if (!res.ok) return showToast(res.error);
    setBody("");
    showToast("Comentário publicado!");
  }

  const n = item.comments.length;
  return (
    <div className="mt-2">
      <h2 className="mb-3 text-[1.02rem] font-semibold">
        {n} {n === 1 ? "comentário" : "comentários"}
      </h2>
      {user ? (
      <form onSubmit={submit} className="mb-[18px] rounded-xl border border-rule bg-surface p-3.5">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={2}
          placeholder="Escreva uma resposta..."
          aria-label="Comentário"
          className="field w-full resize-y"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[.8rem] text-stone">
            Comentando como <strong className="text-ink">{user.displayName}</strong>
          </span>
          <button type="submit" disabled={sending} className="btn btn-primary">
            Comentar
          </button>
        </div>
      </form>
      ) : (
        <p className="mb-[18px] rounded-xl border border-rule bg-surface p-3.5 text-[.85rem] text-stone">
          <Link href={`/login?next=${encodeURIComponent(itemHref(item))}`} className="font-medium text-blue-deep underline">Entre na sua conta</Link> para comentar.
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border border-rule bg-surface divide-y divide-rule">
        {n ? (
          item.comments.map((c) => (
            <div key={c.id} className="px-3.5 py-3">
              <div className="mb-[5px] text-[.78rem] text-stone">
                <strong className="text-ink">{c.author}</strong> · {timeAgo(c.date)}
              </div>
              <p className="whitespace-pre-wrap text-[.9rem]">{c.body}</p>
            </div>
          ))
        ) : (
          <p className="px-3.5 py-3 text-[.85rem] text-stone-light">Nenhum comentário ainda. Seja a primeira pessoa a responder.</p>
        )}
      </div>
    </div>
  );
}
