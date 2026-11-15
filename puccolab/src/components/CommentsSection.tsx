"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Flag, Trash2 } from "lucide-react";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { itemHref, rankComments, timeAgo } from "@/lib/utils";
import { reasonLabel } from "@/lib/reports";
import { blockedMessage } from "@/lib/account";
import type { Comment, Item } from "@/lib/types";
import ConfirmDialog from "@/components/ConfirmDialog";
import ReportDialog from "@/components/ReportDialog";
import AppealBox from "@/components/AppealBox";
import { CommentVotes, HonorPoints, ProfessorBadge } from "@/components/ItemParts";

export default function CommentsSection({ item }: { item: Item }) {
  const user = useStore((s) => s.user);
  const commentBlocked = useStore((s) => blockedMessage(s.account, "comment"));
  const reportBlocked = useStore((s) => blockedMessage(s.account, "report"));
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

  /** Motivo, quando um admin apaga o comentário de outra pessoa (vai no aviso ao autor). */
  const [modReason, setModReason] = useState("");
  const moderating = toDelete !== null && item.comments.find((c) => c.id === toDelete)?.authorId !== user?.id;

  async function confirmDelete() {
    if (!toDelete || deleting) return;
    setDeleting(true);
    const res = await deleteComment(item.id, toDelete, moderating ? modReason : undefined);
    setDeleting(false);
    setToDelete(null);
    setModReason("");
    showToast(res.ok ? (moderating ? "Comentário apagado. O autor foi avisado." : "Comentário apagado.") : res.error);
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
  // Link de notificação (#comentario-<id>): rola até o comentário e o destaca por alguns segundos.
  // Espera a página terminar de montar (o layout volta ao topo ao trocar de página).
  useEffect(() => {
    function focusHash() {
      const id = window.location.hash.slice(1);
      if (!id.startsWith("comentario-")) return;
      const t = setTimeout(() => {
        const el = document.getElementById(id);
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("comment-flash");
        setTimeout(() => el.classList.remove("comment-flash"), 2600);
      }, 250);
      return () => clearTimeout(t);
    }
    const cleanup = focusHash();
    window.addEventListener("hashchange", focusHash);
    return () => {
      cleanup?.();
      window.removeEventListener("hashchange", focusHash);
    };
  }, [item.id]);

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
      {user && commentBlocked ? (
        <p className="mb-[18px] rounded-xl border border-gold/50 bg-gold-mist p-3.5 text-[.85rem] text-ink">
          {commentBlocked}
        </p>
      ) : user ? (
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
            <div key={c.id} id={`comentario-${c.id}`} className={`scroll-mt-24 px-3.5 py-3 transition-colors duration-700 ${c.removed ? "bg-red-mist/40" : ""}`}>
              <div className="mb-[5px] flex items-center gap-2 text-[.78rem] text-stone">
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5">
                  <strong className="text-ink">{c.author}</strong>
                  {c.authorIsProfessor && <ProfessorBadge />}
                  <HonorPoints points={c.authorPoints} />
                  <span>· {timeAgo(c.date)}</span>
                </span>
                {(user?.id === c.authorId || user?.isAdmin) && (
                  <button
                    type="button"
                    onClick={() => setToDelete(c.id)}
                    aria-label={user?.id === c.authorId ? "Apagar comentário" : "Apagar comentário (moderação)"}
                    title={user?.id === c.authorId ? "Apagar comentário" : "Apagar comentário (moderação)"}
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
                      onClick={() => (!user ? showToast("Entre na sua conta para denunciar.") : reportBlocked ? showToast(reportBlocked) : setToReport(c.id))}
                      aria-label="Denunciar comentário"
                      title="Denunciar comentário"
                      aria-haspopup="dialog"
                      className="-my-1.5 -mr-1.5 flex size-8 items-center justify-center rounded-lg text-stone-light hover:bg-red-mist hover:text-red-deep"
                    >
                      <Flag size={16} />
                    </button>
                  ))}
              </div>
              {c.removed && (
                <div className="mb-1.5 text-[.78rem] font-medium text-red-deep">
                  <p>
                    Removido pela moderação ({c.removed.reasons.map(reasonLabel).join(", ") || "—"}). Só você e a moderação veem.
                    {c.removed.note ? ` Justificativa: ${c.removed.note}` : ""}
                  </p>
                  {user?.id === c.authorId && (
                    <AppealBox target="comment" id={c.id} decisionAt={c.removed.at} what="remoção do comentário" />
                  )}
                </div>
              )}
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
        title={moderating ? "Apagar este comentário (moderação)?" : "Apagar este comentário?"}
        message={
          <>
            <p>
              <strong className="text-ink">Depois de apagado, o comentário não poderá ser recuperado.</strong>
            </p>
            {moderating && (
              <label className="mt-1 flex flex-col gap-1 text-[.82rem] font-medium text-stone">
                Motivo para o autor (opcional)
                <textarea
                  value={modReason}
                  onChange={(e) => setModReason(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder="Ex.: ofensivo, spam…"
                  className="field resize-y"
                />
              </label>
            )}
          </>
        }
        confirmLabel="Apagar definitivamente"
        busyLabel="Apagando…"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => {
          setToDelete(null);
          setModReason("");
        }}
      />
    </div>
  );
}
