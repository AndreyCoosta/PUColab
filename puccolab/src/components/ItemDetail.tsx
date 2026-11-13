"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Bookmark, Download, FileText, Flag, Share2, ShieldAlert, Hourglass, Trash2 } from "lucide-react";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { itemHref, timeAgo } from "@/lib/utils";
import type { Item, Material } from "@/lib/types";
import CommentsSection from "@/components/CommentsSection";
import RefText from "@/components/RefText";
import ConfirmDialog from "@/components/ConfirmDialog";
import ReportDialog from "@/components/ReportDialog";
import ItemCard from "@/components/ItemCard";
import { EmptyState, HonorPoints, ProfessorBadge, SubjectTag, TypeTag, VerifiedBadge, VoteColumn } from "@/components/ItemParts";

const SCAN_POLL_MS = 15_000;
const SCAN_MAX_POLLS = 40; // ~10 min; depois disso o cron do servidor termina a verificação

/** Aviso de verificação (só o autor vê material não aprovado). Acompanha o resultado enquanto está em análise. */
function ScanNotice({ item }: { item: Material }) {
  const checkScan = useStore((s) => s.checkScan);
  const [slow, setSlow] = useState(false);
  const pending = item.scanStatus === "pending";

  useEffect(() => {
    if (!pending) return;
    let polls = 0;
    void checkScan(item.id);
    const timer = setInterval(() => {
      if (++polls >= SCAN_MAX_POLLS) {
        clearInterval(timer);
        setSlow(true);
        return;
      }
      void checkScan(item.id);
    }, SCAN_POLL_MS);
    return () => clearInterval(timer);
  }, [pending, item.id, checkScan]);

  if (item.scanStatus === "clean") return null;
  if (pending) {
    return (
      <div role="status" className="mb-[18px] flex items-start gap-2.5 rounded-[10px] bg-gold-mist px-4 py-3 text-[.87rem] text-gold-deep">
        <Hourglass size={17} className="mt-px shrink-0" />
        <p>
          <strong>Arquivo em análise pelo antivírus.</strong> Só você está vendo este material; ele aparece para a turma
          assim que for aprovado.{" "}
          {slow ? "A verificação está demorando mais que o normal, mas continua em segundo plano." : "Isso costuma levar de segundos a alguns minutos."}
        </p>
      </div>
    );
  }
  return (
    <div role="alert" className="mb-[18px] flex items-start gap-2.5 rounded-[10px] bg-red-mist px-4 py-3 text-[.87rem] text-red-deep">
      <ShieldAlert size={17} className="mt-px shrink-0" />
      <p>
        <strong>Arquivo bloqueado.</strong> {item.scanReason ?? "O arquivo não passou na verificação."} O arquivo foi removido
        e o material não aparece para mais ninguém.
      </p>
    </div>
  );
}

function MaterialBody({ item }: { item: Material }) {
  return (
    <div className="mb-[18px] rounded-xl border border-rule bg-surface px-[22px] py-5">
      <p className="whitespace-pre-wrap text-[.96rem] leading-[1.7]">
        <RefText text={item.description} />
      </p>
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
  const fetchItem = useStore((s) => s.fetchItem);
  const fetchPage = useStore((s) => s.fetchPage);
  // A publicação vem completa do banco ao abrir (com os comentários); a do feed só tem a contagem.
  const [status, setStatus] = useState<"loading" | "ok" | "missing" | "error">("loading");
  const [relatedIds, setRelatedIds] = useState<string[]>([]);
  const toggleSave = useStore((s) => s.toggleSave);
  const addDownload = useStore((s) => s.addDownload);
  const saved = useStore((s) => s.savedIds.includes(id));
  const userId = useStore((s) => s.user?.id);
  const deleteItem = useStore((s) => s.deleteItem);
  const { showToast } = useUI();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const alreadyReported = useStore((s) => s.reported.items.includes(id));
  const [reportOpen, setReportOpen] = useState(false);

  const found = items.find((i) => i.id === id && i.kind === kind);
  const subjectCode = found?.subjectCode;
  useEffect(() => {
    let alive = true;
    fetchItem(id).then((res) => alive && setStatus(res.ok ? "ok" : res.error === "not-found" ? "missing" : "error"));
    return () => {
      alive = false;
    };
    // userId: entrar/sair muda o que a pessoa pode ver (material em verificação, por exemplo)
  }, [id, fetchItem, userId]);
  // Outras publicações da mesma disciplina: as 3 mais quentes, sem esta.
  useEffect(() => {
    if (!subjectCode) return;
    let alive = true;
    fetchPage({ subject: subjectCode, sort: "hot" }, 0, 4).then((res) => {
      if (alive && res.ok) setRelatedIds(res.ids.filter((x) => x !== id).slice(0, 3));
    });
    return () => {
      alive = false;
    };
  }, [subjectCode, id, fetchPage]);

  const item = found;
  // Recém-apagado: não pisca "não encontrado" enquanto a navegação acontece.
  if (!item && deleting) return null;
  if (!item && status === "loading") return <p className="py-10 text-center text-[.9rem] text-stone-light">Carregando…</p>;
  if (!item && status === "error") return <EmptyState title="Não foi possível carregar." sub="Confira a conexão e recarregue a página." />;
  if (!item) return <EmptyState title={kind === "material" ? "Material não encontrado." : "Fórum não encontrado."} />;

  const related = relatedIds.map((rid) => items.find((i) => i.id === rid)).filter((i): i is Item => i !== undefined);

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
    if (!m.filePath || m.scanStatus !== "clean") return;
    // O servidor confere a aprovação, conta o download e redireciona para um link temporário.
    window.open(`/api/download/${m.id}`, "_blank", "noopener");
    addDownload(m.id);
  }

  async function confirmDelete() {
    if (deleting) return;
    setDeleting(true);
    const res = await deleteItem(id);
    if (!res.ok) {
      setDeleting(false);
      setConfirmOpen(false);
      showToast(res.error);
      return;
    }
    showToast(item!.kind === "material" ? "Material apagado." : "Fórum apagado.");
    router.replace(`/materias/${item!.subjectCode}`);
  }

  async function onSave() {
    const res = await toggleSave(id);
    if (!res.ok) showToast(res.error);
  }

  return (
    <>
      {/* Volta para a página anterior. Quem entrou direto (link compartilhado) vai para o início,
          em vez de sair do site. */}
      <button
        type="button"
        onClick={() => {
          if (useUI.getState().pagesVisited > 1) router.back();
          else router.push("/");
        }}
        className="mb-2.5 inline-flex items-center gap-1.5 rounded-lg py-1.5 pr-2 text-[.88rem] font-medium text-stone hover:text-ink"
      >
        <ArrowLeft size={16} /> Voltar
      </button>

      <div className="mb-[18px] flex gap-4">
        <VoteColumn id={item.id} score={item.score} large />
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <SubjectTag code={item.subjectCode} name={item.subjectName} />
            <TypeTag label={item.kind === "material" ? item.docType : item.tag} />
          </div>
          <h1 className="mt-1.5 text-[clamp(1.3rem,2.6vw,1.85rem)] font-semibold">
            {item.title}
            {item.authorIsProfessor && (
              <>
                {" "}
                <VerifiedBadge size={24} />
              </>
            )}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[.85rem] text-stone">
            <span className="inline-flex items-center gap-1.5">
              {item.kind === "material" ? `Enviado por ${item.author}` : item.author}
              {item.authorIsProfessor && <ProfessorBadge />}
              <HonorPoints points={item.authorPoints} />
            </span>
            <span>
              ·{" "}
              {(item.kind === "material"
                ? [timeAgo(item.date), item.pages ? `${item.pages} páginas` : null, `${item.downloads} downloads`]
                : [timeAgo(item.date)]
              )
                .filter(Boolean)
                .join(" · ")}
            </span>
          </p>
        </div>
      </div>

      {item.kind === "material" ? (
        <>
          <ScanNotice key={item.id} item={item} />
          <MaterialBody item={item} />
        </>
      ) : (
        <div className="mb-[18px] rounded-xl border border-rule bg-surface px-[22px] py-5">
          <p className="whitespace-pre-wrap text-[.96rem] leading-[1.7]">
            <RefText text={item.body} />
          </p>
        </div>
      )}

      <div className="mb-[26px] flex flex-wrap gap-2">
        {item.kind === "material" && item.filePath && item.scanStatus === "clean" && (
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
        {userId === item.authorId && (
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={deleting}
            aria-haspopup="dialog"
            className="btn btn-ghost text-red-deep hover:bg-red-mist disabled:opacity-60 sm:ml-auto"
          >
            <Trash2 size={14} /> Apagar
          </button>
        )}
        {userId !== item.authorId && (
          <button
            type="button"
            onClick={() => (userId ? setReportOpen(true) : showToast("Entre na sua conta para denunciar."))}
            disabled={alreadyReported}
            aria-haspopup="dialog"
            title={alreadyReported ? "Você já denunciou esta publicação" : undefined}
            className="btn btn-ghost text-stone hover:text-red-deep disabled:pointer-events-none disabled:opacity-60 sm:ml-auto"
          >
            <Flag size={14} /> {alreadyReported ? "Denunciado" : "Denunciar"}
          </button>
        )}
      </div>

      <ReportDialog key={`report-${item.id}-${reportOpen}`} target={reportOpen ? { type: "item", id: item.id } : null} onClose={() => setReportOpen(false)} />

      <ConfirmDialog
        open={confirmOpen}
        title={item.kind === "material" ? "Apagar este material?" : "Apagar este fórum?"}
        message={
          <>
            <p>
              <strong className="text-ink">Depois de apagado, o post não poderá ser recuperado.</strong>
            </p>
            <p>
              {item.kind === "material"
                ? "O arquivo anexado, os comentários e os votos também serão apagados."
                : "Os comentários e os votos também serão apagados."}
            </p>
          </>
        }
        confirmLabel="Apagar definitivamente"
        busyLabel="Apagando…"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />

      <CommentsSection key={item.id} item={item} />

      {related.length > 0 && (
        <div className="mt-[30px]">
          <h2 className="mb-3 text-[1.02rem] font-semibold">
            Outros {item.kind === "material" ? "materiais" : "posts"} de {item.subjectCode}
          </h2>
          <div className="flex flex-col gap-3">
            {related.map((r) => (
              <ItemCard key={r.id} item={r} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}
