"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Ban, ChevronDown, ExternalLink, Trash2 } from "lucide-react";
import { adminApi, REPORT_STATUS_LABEL, type ReportDetail, type ReportGroup, type ReportStatus } from "@/lib/admin";
import { reasonLabel } from "@/lib/reports";
import { timeAgo } from "@/lib/utils";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import ConfirmDialog from "@/components/ConfirmDialog";

type Filter = "open" | "closed" | "all";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "open", label: "Abertas" },
  { id: "closed", label: "Fechadas" },
  { id: "all", label: "Todas" },
];

/** Fila de denúncias agrupadas por conteúdo, com as ações de moderação. */
export default function ReportQueue({ onChanged }: { onChanged: () => void }) {
  const [filter, setFilter] = useState<Filter>("open");
  const [groups, setGroups] = useState<ReportGroup[] | null>(null);
  const [error, setError] = useState("");
  const showToast = useUI((s) => s.showToast);
  const reloadItems = useStore((s) => s.load);
  /** Ação que pede confirmação: suspender ou apagar o conteúdo de um grupo. */
  const [pending, setPending] = useState<{ group: ReportGroup; action: "suspend" | "delete" } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await adminApi.reportQueue(filter);
    if (res.ok) {
      setGroups(res.data);
      setError("");
    } else setError(res.error);
  }, [filter]);

  // Carga ao abrir e ao trocar o filtro (o estado muda só quando a resposta chega).
  useEffect(() => {
    let alive = true;
    adminApi.reportQueue(filter).then((res) => {
      if (!alive) return;
      if (res.ok) {
        setGroups(res.data);
        setError("");
      } else setError(res.error);
    });
    return () => {
      alive = false;
    };
  }, [filter]);

  async function after(message: string) {
    showToast(message);
    await Promise.all([load(), reloadItems()]);
    onChanged();
  }

  async function setStatus(g: ReportGroup, status: ReportStatus) {
    const res = await adminApi.setReportStatus(g.report_ids, status);
    if (!res.ok) return showToast(res.error);
    await after(
      status === "resolved" ? "Denúncias resolvidas." : status === "dismissed" ? "Denúncias descartadas." : status === "reviewing" ? "Marcadas como em análise." : "Denúncias reabertas.",
    );
  }

  async function confirmAction() {
    if (!pending) return;
    setBusy(true);
    const { group: g, action } = pending;
    const res =
      action === "suspend"
        ? await adminApi.suspend(g.item_id!, reason)
        : await adminApi.deleteContent(g.target_type, (g.target_type === "item" ? g.item_id : g.comment_id)!, reason);
    if (res.ok && action === "delete") await adminApi.setReportStatus(g.report_ids, "resolved");
    setBusy(false);
    setPending(null);
    setReason("");
    if (!res.ok) return showToast(res.error);
    await after(action === "suspend" ? "Publicação suspensa. O autor foi avisado." : "Conteúdo apagado. O autor foi avisado.");
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded-full px-3 py-1.5 text-[.84rem] font-medium ${filter === f.id ? "bg-ink text-paper" : "bg-chip text-stone hover:text-ink"}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="rounded-xl bg-red-mist px-4 py-3 text-[.88rem] text-red-deep">{error}</p>
      ) : !groups ? (
        <p className="py-8 text-center text-[.88rem] text-stone-light">Carregando…</p>
      ) : groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-rule bg-surface px-5 py-10 text-center text-[.9rem] text-stone">
          {filter === "open" ? "Nenhuma denúncia aberta. 🎉" : "Nenhuma denúncia aqui."}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((g) => (
            <ReportCard
              key={g.key}
              g={g}
              onStatus={(s) => setStatus(g, s)}
              onSuspend={() => setPending({ group: g, action: "suspend" })}
              onDelete={() => setPending({ group: g, action: "delete" })}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={pending !== null}
        title={pending?.action === "suspend" ? "Suspender esta publicação?" : "Apagar este conteúdo?"}
        message={
          <>
            <p>
              {pending?.action === "suspend"
                ? "Ela some para o público e o autor é avisado. Dá para reativar depois."
                : "Depois de apagado, o conteúdo não poderá ser recuperado. O autor é avisado e as denúncias ficam como resolvidas."}
            </p>
            <label className="mt-1 flex flex-col gap-1 text-[.82rem] font-medium text-stone">
              Motivo para o autor (opcional)
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} className="field resize-y" />
            </label>
          </>
        }
        confirmLabel={pending?.action === "suspend" ? "Suspender" : "Apagar definitivamente"}
        busyLabel="Aguarde…"
        busy={busy}
        onConfirm={confirmAction}
        onCancel={() => {
          setPending(null);
          setReason("");
        }}
      />
    </div>
  );
}

function ReportCard({
  g,
  onStatus,
  onSuspend,
  onDelete,
}: {
  g: ReportGroup;
  onStatus: (s: ReportStatus) => void;
  onSuspend: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState<ReportDetail[] | null>(null);
  const isOpen = g.open_count > 0;
  const kindLabel = g.target_type === "comment" ? "Comentário" : g.item_kind === "material" ? "Material" : "Publicação";
  const href = g.item_id && g.item_kind && g.target_exists ? `/${g.item_kind}/${g.item_id}` : null;

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !details) {
      const res = await adminApi.reportDetails(g.report_ids);
      setDetails(res.ok ? res.data : []);
    }
  }

  return (
    <article className={`rounded-xl border bg-surface ${isOpen ? "border-red/30" : "border-rule"}`}>
      <div className="p-4">
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[.72rem] font-semibold">
          <span className="rounded bg-chip px-2 py-[3px] text-stone">{kindLabel}</span>
          {g.item_is_test && <span className="rounded bg-gold-mist px-2 py-[3px] text-gold-deep">Teste</span>}
          {g.item_suspended && <span className="rounded bg-red-mist px-2 py-[3px] text-red-deep">Suspensa</span>}
          {!g.target_exists && <span className="rounded bg-chip px-2 py-[3px] text-stone-light">Já apagado</span>}
          <span className={`ml-auto rounded px-2 py-[3px] ${isOpen ? "bg-red-mist text-red-deep" : "bg-chip text-stone"}`}>
            {g.total} {g.total === 1 ? "denúncia" : "denúncias"}
            {isOpen && g.open_count !== g.total ? ` · ${g.open_count} abertas` : ""}
          </span>
        </div>

        <p className="font-semibold leading-snug">
          {g.target_type === "comment" ? `Em “${g.title ?? "publicação"}”` : (g.title ?? "Sem título")}
        </p>
        {g.body && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[.86rem] text-stone">{g.body}</p>}
        <p className="mt-2 text-[.78rem] text-stone-light">
          Autor: {g.author_name ?? "—"} · última denúncia {timeAgo(g.last_reported_at)}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {g.reasons.map((r) => (
            <span key={r} className="rounded-full border border-rule px-2.5 py-0.5 text-[.76rem] text-stone">
              {reasonLabel(r)}
            </span>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {href && (
            <Link href={href} className="btn btn-ghost">
              <ExternalLink size={14} /> Abrir
            </Link>
          )}
          {isOpen ? (
            <>
              <button type="button" onClick={() => onStatus("resolved")} className="btn btn-ghost">
                Resolver
              </button>
              <button type="button" onClick={() => onStatus("dismissed")} className="btn btn-ghost">
                Descartar
              </button>
              <button type="button" onClick={() => onStatus("reviewing")} className="btn btn-ghost">
                Em análise
              </button>
            </>
          ) : (
            <button type="button" onClick={() => onStatus("pending")} className="btn btn-ghost">
              Reabrir
            </button>
          )}
          {g.target_type === "item" && g.target_exists && !g.item_suspended && (
            <button type="button" onClick={onSuspend} className="btn btn-ghost text-red-deep hover:bg-red-mist">
              <Ban size={14} /> Suspender
            </button>
          )}
          {g.target_exists && (
            <button type="button" onClick={onDelete} className="btn btn-ghost text-red-deep hover:bg-red-mist">
              <Trash2 size={14} /> Apagar
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between border-t border-rule px-4 py-2.5 text-left text-[.82rem] font-medium text-stone hover:bg-paper"
      >
        Ver as denúncias
        <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="divide-y divide-rule border-t border-rule">
          {!details ? (
            <li className="px-4 py-3 text-[.84rem] text-stone-light">Carregando…</li>
          ) : (
            details.map((d) => (
              <li key={d.id} className="px-4 py-3 text-[.84rem]">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{reasonLabel(d.reason)}</strong>
                  <span className="rounded bg-chip px-1.5 py-px text-[.72rem] text-stone">{REPORT_STATUS_LABEL[d.status]}</span>
                  <span className="text-[.76rem] text-stone-light">
                    por {d.reporter?.display_name ?? "conta apagada"} · {timeAgo(d.created_at)}
                  </span>
                </div>
                {d.details && <p className="mt-1 whitespace-pre-wrap text-stone">{d.details}</p>}
              </li>
            ))
          )}
        </ul>
      )}
    </article>
  );
}
