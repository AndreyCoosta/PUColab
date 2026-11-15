"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Clock, EyeOff, FileText, Flag, FlaskConical, Hourglass, LayoutDashboard, MessageSquare, RefreshCw, Scale, ScrollText, Send, ShieldAlert, ShieldCheck, UserCheck, Users } from "lucide-react";
import { adminApi, type Overview } from "@/lib/admin";
import AppealQueue from "@/components/admin/AppealQueue";
import CaseQueue from "@/components/admin/CaseQueue";
import ModerationHistory from "@/components/admin/ModerationHistory";
import ModerationList from "@/components/admin/ModerationList";
import BroadcastForm from "@/components/admin/BroadcastForm";

export type AdminTab = "geral" | "denuncias" | "apelos" | "conteudo" | "historico" | "notificar";

const TABS: { id: AdminTab; label: string; Icon: typeof Flag }[] = [
  { id: "geral", label: "Visão geral", Icon: LayoutDashboard },
  { id: "denuncias", label: "Denúncias", Icon: Flag },
  { id: "apelos", label: "Apelos", Icon: Scale },
  { id: "conteudo", label: "Conteúdo fora do ar", Icon: ShieldAlert },
  { id: "historico", label: "Histórico", Icon: ScrollText },
  { id: "notificar", label: "Enviar notificação", Icon: Send },
];

/** Painel de controle do admin: visão geral, denúncias, conteúdo moderado e notificação geral. */
/** `focus`: id do post/comentário (abas Denúncias e Apelos) ou do material (aba Conteúdo) vindo de uma notificação. */
export default function AdminPanel({ initialTab, focus }: { initialTab: AdminTab; focus?: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState("");

  const loadOverview = useCallback(async () => {
    const res = await adminApi.overview();
    if (res.ok) {
      setOverview(res.data);
      setOverviewError("");
    } else setOverviewError(res.error);
  }, []);

  // Carga inicial e a cada troca de aba, para os números das abas ficarem em dia
  // (o estado muda só quando a resposta chega).
  useEffect(() => {
    let alive = true;
    adminApi.overview().then((res) => {
      if (!alive) return;
      if (res.ok) {
        setOverview(res.data);
        setOverviewError("");
      } else setOverviewError(res.error);
    });
    return () => {
      alive = false;
    };
  }, [tab]);

  function go(next: AdminTab) {
    setTab(next);
    router.replace(next === "geral" ? "/admin" : `/admin?aba=${next}`, { scroll: false });
  }

  const badge = (id: AdminTab) =>
    id === "denuncias" ? overview?.open_reports : id === "apelos" ? (overview?.appeals_pending ?? 0) : id === "conteudo" ? (overview ? overview.blocked + overview.suspended + overview.removed : 0) : 0;

  return (
    <div>
      <div className="mb-5 flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-mist text-red-deep">
          <ShieldCheck size={20} />
        </span>
        <div>
          <h1 className="text-[1.5rem] font-semibold leading-tight">Painel de controle</h1>
          <p className="text-[.88rem] text-stone">Moderação e avisos da plataforma. Só admins veem esta página.</p>
        </div>
      </div>

      <div role="tablist" aria-label="Seções do painel" className="mb-5 flex gap-1 overflow-x-auto rounded-xl border border-rule bg-surface p-1">
        {TABS.map(({ id, label, Icon }) => {
          const n = badge(id) ?? 0;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => go(id)}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-[.86rem] font-medium ${
                tab === id ? "bg-blue-mist text-blue-deep" : "text-stone hover:bg-paper hover:text-ink"
              }`}
            >
              <Icon size={15} /> {label}
              {n > 0 && (
                <span className="rounded-full bg-red px-1.5 py-px font-mono text-[.68rem] font-semibold text-white">{n}</span>
              )}
            </button>
          );
        })}
      </div>

      {tab === "geral" && <OverviewTab overview={overview} error={overviewError} onRefresh={loadOverview} onGo={go} />}
      {tab === "denuncias" && <CaseQueue onChanged={loadOverview} focus={tab === initialTab ? focus : undefined} />}
      {tab === "apelos" && <AppealQueue onChanged={loadOverview} focus={tab === initialTab ? focus : undefined} />}
      {tab === "conteudo" && <ModerationList onChanged={loadOverview} focus={tab === initialTab ? focus : undefined} />}
      {tab === "historico" && <ModerationHistory />}
      {tab === "notificar" && <BroadcastForm />}
    </div>
  );
}

function OverviewTab({
  overview,
  error,
  onRefresh,
  onGo,
}: {
  overview: Overview | null;
  error: string;
  onRefresh: () => void;
  onGo: (tab: AdminTab) => void;
}) {
  if (error) return <p className="rounded-xl bg-red-mist px-4 py-3 text-[.88rem] text-red-deep">{error}</p>;
  if (!overview) return <p className="py-8 text-center text-[.88rem] text-stone-light">Carregando…</p>;

  const cards: { label: string; value: number; Icon: typeof Flag; tone?: "red" | "gold"; tab?: AdminTab; hint?: string }[] = [
    { label: "Casos sem responsável", value: overview.cases_open, Icon: Flag, tone: "red", tab: "denuncias", hint: "Denúncias esperando um admin" },
    { label: "Casos em análise", value: overview.cases_reviewing, Icon: UserCheck, tone: "gold", tab: "denuncias" },
    { label: "Apelos esperando", value: overview.appeals_pending ?? 0, Icon: Scale, tone: "red", tab: "apelos", hint: "Pedidos de revisão de uma punição" },
    { label: "Bloqueados pelo antivírus", value: overview.blocked, Icon: ShieldAlert, tone: "red", tab: "conteudo" },
    { label: "Suspensos pela moderação", value: overview.suspended, Icon: Ban, tone: "red", tab: "conteudo" },
    { label: "Removidos pela moderação", value: overview.removed, Icon: EyeOff, tab: "conteudo", hint: "Escondidos, não apagados" },
    { label: "Em análise no antivírus", value: overview.scanning, Icon: Hourglass, tone: "gold", tab: "conteudo" },
    { label: "Contas suspensas", value: overview.users_suspended, Icon: Clock, tone: "gold", hint: "Só podem votar até o prazo" },
    { label: "Contas banidas", value: overview.users_banned, Icon: Ban, hint: "Só veem e baixam" },
    { label: "Usuários", value: overview.users, Icon: Users, hint: `${overview.admins} ${overview.admins === 1 ? "admin" : "admins"}` },
    { label: "Fóruns", value: overview.posts, Icon: MessageSquare },
    { label: "Materiais", value: overview.materials, Icon: FileText },
    { label: "Comentários", value: overview.comments, Icon: MessageSquare },
    { label: "Publicações de teste", value: overview.test_items, Icon: FlaskConical, tone: "gold", hint: "Só admins veem" },
  ];

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-3">
        {cards.map(({ label, value, Icon, tone, tab, hint }) => {
          const alert = tone === "red" && value > 0;
          const body = (
            <>
              <span
                className={`flex size-9 items-center justify-center rounded-lg ${
                  alert ? "bg-red-mist text-red-deep" : tone === "gold" && value > 0 ? "bg-gold-mist text-gold-deep" : "bg-chip text-stone"
                }`}
              >
                <Icon size={17} />
              </span>
              <span className="mt-3 block font-mono text-[1.6rem] font-semibold leading-none">{value}</span>
              <span className="mt-1.5 block text-[.84rem] font-medium">{label}</span>
              {hint && <span className="block text-[.76rem] text-stone-light">{hint}</span>}
            </>
          );
          const cls = `rounded-xl border bg-surface p-4 text-left ${alert ? "border-red/40" : "border-rule"}`;
          return tab ? (
            <button key={label} type="button" onClick={() => onGo(tab)} className={`${cls} hover:bg-paper`}>
              {body}
            </button>
          ) : (
            <div key={label} className={cls}>
              {body}
            </div>
          );
        })}
      </div>
      <button type="button" onClick={onRefresh} className="btn btn-ghost mt-4">
        <RefreshCw size={14} /> Atualizar números
      </button>
    </div>
  );
}
