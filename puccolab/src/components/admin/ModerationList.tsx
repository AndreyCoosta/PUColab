"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Gavel, RotateCcw, Trash2 } from "lucide-react";
import { adminApi, type ModerationItem } from "@/lib/admin";
import { reasonLabel } from "@/lib/reports";
import { timeAgo } from "@/lib/utils";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import ConfirmDialog from "@/components/ConfirmDialog";
import AccountSanctionFields, { choiceEndsAt, choiceValid, initialChoice, type SanctionChoice } from "@/components/admin/AccountSanctionFields";
import UserContextPanel, { RestrictionTag } from "@/components/admin/UserContextPanel";

/**
 * Conteúdo fora do ar: bloqueado ou em análise no antivírus, suspenso e removido pela moderação.
 * "Punir autor…" suspende ou bane a conta de quem publicou (ex.: material malicioso).
 */
export default function ModerationList({ onChanged, focus }: { onChanged: () => void; focus?: string }) {
  const [rows, setRows] = useState<ModerationItem[] | null>(null);
  const [error, setError] = useState("");
  const [toDelete, setToDelete] = useState<ModerationItem | null>(null);
  const [toPunish, setToPunish] = useState<ModerationItem | null>(null);
  const [busy, setBusy] = useState(false);
  const showToast = useUI((s) => s.showToast);
  const reloadItems = useStore((s) => s.load);
  const focusedOnce = useRef(false);

  // Vindo de uma notificação: rola até o material citado, uma vez.
  useEffect(() => {
    if (!focus || !rows || focusedOnce.current) return;
    const el = document.getElementById(`conteudo-${focus}`);
    if (!el) return;
    focusedOnce.current = true;
    setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
  }, [rows, focus]);

  const load = useCallback(async () => {
    const res = await adminApi.moderationItems();
    if (res.ok) {
      setRows(res.data);
      setError("");
    } else setError(res.error);
  }, []);

  // Carga ao abrir (o estado muda só quando a resposta chega).
  useEffect(() => {
    let alive = true;
    adminApi.moderationItems().then((res) => {
      if (!alive) return;
      if (res.ok) {
        setRows(res.data);
        setError("");
      } else setError(res.error);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function refresh(message: string) {
    showToast(message);
    await Promise.all([load(), reloadItems()]);
    onChanged();
  }

  async function unsuspend(id: string) {
    const res = await adminApi.unsuspend(id);
    if (!res.ok) return showToast(res.error);
    await refresh("Publicação reativada. O autor foi avisado.");
  }

  async function restore(id: string) {
    const res = await adminApi.restore("item", id, "Restaurada pela moderação.");
    if (!res.ok) return showToast(res.error);
    await refresh("Publicação restaurada. O autor foi avisado.");
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setBusy(true);
    const res = await adminApi.deleteContent("item", toDelete.id, toDelete.scan_status === "blocked" ? "Arquivo bloqueado pelo antivírus" : "");
    setBusy(false);
    setToDelete(null);
    if (!res.ok) return showToast(res.error);
    await refresh("Publicação apagada.");
  }

  if (error) return <p className="rounded-xl bg-red-mist px-4 py-3 text-[.88rem] text-red-deep">{error}</p>;
  if (!rows) return <p className="py-8 text-center text-[.88rem] text-stone-light">Carregando…</p>;

  const blocked = rows.filter((r) => r.scan_status === "blocked");
  const scanning = rows.filter((r) => r.scan_status === "pending");
  const suspended = rows.filter((r) => r.suspended_at && !r.removed_at);
  const removed = rows.filter((r) => r.removed_at);

  return (
    <div className="flex flex-col gap-6">
      <Section title="Bloqueados pelo antivírus" empty="Nenhum material bloqueado." rows={blocked} tone="red" focus={focus}>
        {(r) => (
          <>
            <p className="mt-1 text-[.84rem] text-red-deep">{r.scan_reason ?? "Bloqueado na verificação."}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {r.author_id && (
                <button type="button" onClick={() => setToPunish(r)} className="btn btn-ghost text-red-deep hover:bg-red-mist">
                  <Gavel size={14} /> Punir autor…
                </button>
              )}
              <button type="button" onClick={() => setToDelete(r)} className="btn btn-ghost text-red-deep hover:bg-red-mist">
                <Trash2 size={14} /> Apagar registro
              </button>
            </div>
          </>
        )}
      </Section>

      <Section title="Suspensos pela moderação" empty="Nenhuma publicação suspensa." rows={suspended} tone="red" focus={focus}>
        {(r) => (
          <>
            <p className="mt-1 text-[.84rem] text-stone">
              Suspensa {timeAgo(r.suspended_at!)} por {r.suspended_by_name ?? "—"}
              {r.suspension_reason ? ` · Motivo: ${r.suspension_reason}` : ""}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Link href={`/${r.kind}/${r.id}`} className="btn btn-ghost">
                <ExternalLink size={14} /> Abrir
              </Link>
              <button type="button" onClick={() => unsuspend(r.id)} className="btn btn-ghost">
                <RotateCcw size={14} /> Reativar
              </button>
              {r.author_id && (
                <button type="button" onClick={() => setToPunish(r)} className="btn btn-ghost text-red-deep hover:bg-red-mist">
                  <Gavel size={14} /> Punir autor…
                </button>
              )}
              <button type="button" onClick={() => setToDelete(r)} className="btn btn-ghost text-red-deep hover:bg-red-mist">
                <Trash2 size={14} /> Apagar
              </button>
            </div>
          </>
        )}
      </Section>

      <Section title="Removidos pela moderação" empty="Nada removido pela moderação." rows={removed} tone="red" focus={focus}>
        {(r) => (
          <>
            <p className="mt-1 text-[.84rem] text-stone">
              Removida {timeAgo(r.removed_at!)} por {r.removed_by_name ?? "—"} · Motivos:{" "}
              {(r.removal_reasons ?? []).map(reasonLabel).join(", ") || "—"}
            </p>
            {r.removal_note && <p className="text-[.84rem] text-stone">Justificativa: {r.removal_note}</p>}
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Link href={`/${r.kind}/${r.id}`} className="btn btn-ghost">
                <ExternalLink size={14} /> Abrir
              </Link>
              <button type="button" onClick={() => restore(r.id)} className="btn btn-ghost">
                <RotateCcw size={14} /> Restaurar
              </button>
              {r.author_id && (
                <button type="button" onClick={() => setToPunish(r)} className="btn btn-ghost text-red-deep hover:bg-red-mist">
                  <Gavel size={14} /> Punir autor…
                </button>
              )}
            </div>
          </>
        )}
      </Section>

      <Section title="Em análise no antivírus" empty="Nada sendo analisado agora." rows={scanning} tone="gold">
        {() => <p className="mt-1 text-[.84rem] text-stone">Aguardando o resultado do VirusTotal; só o autor vê por enquanto.</p>}
      </Section>

      {toPunish && (
        <PunishUserDialog
          key={toPunish.id}
          row={toPunish}
          onCancel={() => setToPunish(null)}
          onDone={async (message) => {
            setToPunish(null);
            await refresh(message);
          }}
        />
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Apagar esta publicação?"
        message={<p>Depois de apagada, não poderá ser recuperada. O arquivo, os comentários e os votos também serão apagados.</p>}
        confirmLabel="Apagar definitivamente"
        busyLabel="Apagando…"
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

function Section({
  title,
  empty,
  rows,
  tone,
  focus,
  children,
}: {
  title: string;
  empty: string;
  rows: ModerationItem[];
  tone: "red" | "gold";
  focus?: string;
  children: (r: ModerationItem) => React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2.5 flex items-center gap-2 text-[1rem] font-semibold">
        {title}
        <span className={`rounded-full px-2 py-px font-mono text-[.72rem] ${rows.length ? (tone === "red" ? "bg-red-mist text-red-deep" : "bg-gold-mist text-gold-deep") : "bg-chip text-stone"}`}>
          {rows.length}
        </span>
      </h2>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-rule bg-surface px-4 py-5 text-center text-[.86rem] text-stone-light">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {rows.map((r) => (
            <li
              key={r.id}
              id={`conteudo-${r.id}`}
              className={`scroll-mt-24 rounded-xl border bg-surface p-4 ${focus === r.id ? "border-gold ring-2 ring-gold/40" : "border-rule"}`}
            >
              <div className="flex flex-wrap items-center gap-1.5 text-[.72rem] font-semibold">
                <span className="rounded bg-chip px-2 py-[3px] text-stone">{r.kind === "material" ? "Material" : "Publicação"}</span>
                <span className="rounded bg-chip px-2 py-[3px] font-mono text-stone">{r.subject_code}</span>
                {r.is_test && <span className="rounded bg-gold-mist px-2 py-[3px] text-gold-deep">Teste</span>}
                <RestrictionTag restriction={r.author_restriction} />
              </div>
              <p className="mt-1.5 font-semibold leading-snug">{r.title}</p>
              <p className="text-[.78rem] text-stone-light">
                {r.author_name ?? "—"} · publicado {timeAgo(r.created_at)}
              </p>
              {children(r)}
              {r.author_id && (
                <div className="-mx-4 -mb-4 mt-3">
                  <UserContextPanel key={`${r.author_id}-${r.author_restriction}`} userId={r.author_id} name={r.author_name} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Suspender ou banir a conta de quem publicou um conteúdo fora do ar (ex.: material malicioso). */
function PunishUserDialog({ row, onCancel, onDone }: { row: ModerationItem; onCancel: () => void; onDone: (message: string) => void }) {
  const showToast = useUI((s) => s.showToast);
  // Arquivo infectado costuma ser sem querer: o padrão é a suspensão curta, não o banimento.
  const [choice, setChoice] = useState<SanctionChoice>(initialChoice("suspension"));
  const [note, setNote] = useState(row.scan_status === "blocked" ? "Envio de arquivo bloqueado pelo antivírus (material malicioso)." : "");
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (choice.kind === "none") return;
    setBusy(true);
    const res = await adminApi.sanctionUser(row.author_id!, { kind: choice.kind, endsAt: choiceEndsAt(choice), note, itemId: row.id });
    setBusy(false);
    if (!res.ok) return showToast(res.error);
    onDone(choice.kind === "ban" ? "Conta banida. A pessoa foi avisada." : "Conta suspensa. A pessoa foi avisada.");
  }

  return (
    <ConfirmDialog
      open
      title="Punir quem publicou"
      message={
        <>
          <p>
            Por “{row.title}”. A pessoa recebe um aviso com a justificativa. A punição fica no histórico e pode ser retirada depois.
          </p>
          <AccountSanctionFields value={choice} onChange={setChoice} authorName={row.author_name} restriction={row.author_restriction} allowNone={false} />
          <label className="mt-1 flex flex-col gap-1 text-[.82rem] font-medium text-stone">
            Justificativa (obrigatória, vai para a pessoa)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className="field resize-y" />
          </label>
        </>
      }
      confirmLabel={choice.kind === "ban" ? "Banir a conta" : "Suspender a conta"}
      busyLabel="Aguarde…"
      busy={busy}
      confirmDisabled={note.trim().length < 5 || !choiceValid(choice)}
      onConfirm={confirm}
      onCancel={onCancel}
    />
  );
}
