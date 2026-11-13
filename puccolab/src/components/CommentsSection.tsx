"use client";

import Link from "next/link";
import { useState } from "react";
import { Flag, Trash2 } from "lucide-react";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { itemHref, rankComments, timeAgo } from "@/lib/utils";
import type { Comment, Item } from "@/lib/types";
import ConfirmDialog from "@/components/ConfirmDialog";
import ReportDialog from "@/components/ReportDialog";
import { CommentVotes, HonorPoints, ProfessorBadge } from "@/components/ItemParts";

export default function CommentsSection({ item }: { item: Item }) {
  const user = useStore((s) => s.user);
  const addComment = useStore((s) => s.addComment);
  const deleteComment = useStore((s) => s.deleteComment);
  const showToast = useUI((s) => s.showToast);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  /** Comentário aguardando confirmação para ser apagado. */
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const reportedComments = useStore((s) => s.reported.comments);
  /** Comentário com a janela de denúncia aberta. */
  const [toReport, setToReport] = useState<string | null>(null);

  async function confirmDelete() {
    if (!toDelete || deleting) return;
    setDeleting(true);
    const res = await deleteComment(item.id, toDelete);
    setDeleting(false);
    setToDelete(null);
    showToast(res.ok ? "Comentário apagado." : res.error);
  }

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

  // Mais votados primeiro. A ordem é recalculada quando entra ou sai um comentário (e a cada
  // visita), mas não a cada voto: assim o comentário não "pula" debaixo do mouse ao votar.
  const ids = item.comments.map((c) => c.id).join(",");
  const [order, setOrder] = useState(() => ({ ids, list: rankComments(item.comments).map((c) => c.id) }));
  if (order.ids !== ids) setOrder({ ids, list: rankComments(item.comments).map((c) => c.id) });
  const byId = new Map(item.comments.map((c) => [c.id, c]));
  const comments = order.list.map((id) => byId.get(id)).filter((c): c is Comment => c !== undefined);

  // Até os comentários chegarem (vêm ao abrir a publicação), vale a contagem que veio do feed.
  const n = item.commentsLoaded ? item.comments.length : item.commentCount;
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
        {!item.commentsLoaded ? (
          <p className="px-3.5 py-4 text-[.88rem] text-stone">Carregando comentários…</p>
        ) : n ? (
          comments.map((c) => (
            <div key={c.id} className="px-3.5 py-3">
              <div className="mb-[5px] flex items-center gap-2 text-[.78rem] text-stone">
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5">
                  <strong className="text-ink">{c.author}</strong>
                  {c.authorIsProfessor && <ProfessorBadge />}
                  <HonorPoints points={c.authorPoints} />
                  <span>· {timeAgo(c.date)}</span>
                </span>
                {user?.id === c.authorId && (
                  <button
                    type="button"
                    onClick={() => setToDelete(c.id)}
                    aria-label="Apagar comentário"
                    title="Apagar comentário"
                    aria-haspopup="dialog"
                    className="-my-1.5 -mr-1.5 flex size-8 items-center justify-center rounded-lg text-stone-light hover:bg-red-mist hover:text-red-deep"
                  >
                    <Trash2 size={17} />
                  </button>
                )}
                {user?.id !== c.authorId &&
                  (reportedComments.includes(c.id) ? (
                    <span title="Você já denunciou este comentário" className="-my-1.5 -mr-1.5 flex size-8 items-center justify-center text-red-deep/70">
                      <Flag size={16} fill="currentColor" aria-label="Comentário denunciado" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => (user ? setToReport(c.id) : showToast("Entre na sua conta para denunciar."))}
                      aria-label="Denunciar comentário"
                      title="Denunciar comentário"
                      aria-haspopup="dialog"
                      className="-my-1.5 -mr-1.5 flex size-8 items-center justify-center rounded-lg text-stone-light hover:bg-red-mist hover:text-red-deep"
                    >
                      <Flag size={16} />
                    </button>
                  ))}
              </div>
              <p className="whitespace-pre-wrap text-[.9rem]">{c.body}</p>
              <CommentVotes itemId={item.id} commentId={c.id} score={c.score} />
            </div>
          ))
        ) : (
          <p className="px-3.5 py-3 text-[.85rem] text-stone-light">Nenhum comentário ainda. Seja a primeira pessoa a responder.</p>
        )}
      </div>

      <ReportDialog key={`report-${toReport}`} target={toReport ? { type: "comment", id: toReport } : null} onClose={() => setToReport(null)} />

      <ConfirmDialog
        open={toDelete !== null}
        title="Apagar este comentário?"
        message={
          <p>
            <strong className="text-ink">Depois de apagado, o comentário não poderá ser recuperado.</strong>
          </p>
        }
        confirmLabel="Apagar definitivamente"
        busyLabel="Apagando…"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
