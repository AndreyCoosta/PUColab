"use client";

import Link from "next/link";
import { useState } from "react";
import { Bell, FlaskConical, MessageSquare, Plus, Trash2, Wrench } from "lucide-react";
import { adminApi } from "@/lib/admin";
import { FORUM_TAGS } from "@/lib/data";
import { itemHref, timeAgo } from "@/lib/utils";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { useNotifications } from "@/store/useNotifications";
import ConfirmDialog from "@/components/ConfirmDialog";

const card = "rounded-xl border border-rule bg-surface p-5";
const label = "flex flex-col gap-1.5 text-[.82rem] font-medium text-stone";

/**
 * Área de testes do admin: tudo aqui é marcado como teste (amarelo) e não aparece para o público.
 * Serve para conferir notificações, comentários, votos, denúncias e o antivírus.
 */
export default function AdminTests() {
  const showToast = useUI((s) => s.showToast);
  const openPublish = useUI((s) => s.openPublish);
  const items = useStore((s) => s.items);
  const tests = items.filter((i) => i.isTest);
  const reloadItems = useStore((s) => s.load);
  const reloadNotifications = useNotifications((s) => s.load);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  async function clear() {
    setClearing(true);
    const res = await adminApi.clearTestData();
    setClearing(false);
    setConfirmClear(false);
    if (!res.ok) return showToast(res.error);
    await Promise.all([reloadItems(), reloadNotifications()]);
    showToast(`Limpo: ${res.data.items} publicações e ${res.data.notifications} notificações de teste.`);
  }

  return (
    <div>
      <div className="mb-5 flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gold-mist text-gold-deep">
          <Wrench size={20} />
        </span>
        <div>
          <h1 className="text-[1.5rem] font-semibold leading-tight">Área de testes</h1>
          <p className="text-[.88rem] text-stone">
            Teste as funções da plataforma sem afetar ninguém. Tudo que nasce aqui é <strong className="text-gold-deep">de teste</strong>: só
            admins veem e as notificações chegam em amarelo.
          </p>
        </div>
      </div>

      <div className="grid gap-4 min-[900px]:grid-cols-2">
        <TestNotification />
        <TestPost />

        <section className={card}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold">
            <MessageSquare size={17} className="text-stone" /> Testar com duas contas
          </h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[.86rem] leading-relaxed text-stone">
            <li>Com a conta A, crie uma publicação de teste (ao lado).</li>
            <li>
              Entre com a conta B (também admin) e, nessa publicação, <strong>comente</strong>, <strong>vote</strong> e{" "}
              <strong>denuncie</strong>.
            </li>
            <li>
              A conta A recebe as notificações de comentário e upvote em <strong className="text-gold-deep">amarelo</strong>; os
              outros admins recebem a de denúncia, também em amarelo (por ser de teste).
            </li>
            <li>
              Para testar o antivírus, use <strong>Publicar → Enviar material</strong> marcando “Publicação de teste” (um arquivo
              EICAR deve ser bloqueado e gerar o aviso de bloqueio).
            </li>
          </ol>
          <button type="button" onClick={() => openPublish("material")} className="btn btn-ghost mt-3">
            <Plus size={14} /> Enviar material de teste
          </button>
        </section>

        <section className={card}>
          <h2 className="mb-1 flex items-center gap-2 font-semibold">
            <FlaskConical size={17} className="text-gold-deep" /> Publicações de teste
            <span className="rounded-full bg-gold-mist px-2 py-px font-mono text-[.72rem] text-gold-deep">{tests.length}</span>
          </h2>
          {tests.length === 0 ? (
            <p className="mt-2 text-[.86rem] text-stone-light">Nenhuma publicação de teste no momento.</p>
          ) : (
            <ul className="mt-2 divide-y divide-rule">
              {tests.slice(0, 12).map((i) => (
                <li key={i.id} className="py-2">
                  <Link href={itemHref(i)} className="block text-[.88rem] font-medium hover:text-blue-deep hover:underline">
                    {i.title}
                  </Link>
                  <span className="text-[.76rem] text-stone-light">
                    {i.kind === "material" ? "Material" : "Fórum"} · {i.author} · {timeAgo(i.date)} · {i.comments.length} comentários
                  </span>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="btn btn-ghost mt-3 text-red-deep hover:bg-red-mist"
          >
            <Trash2 size={14} /> Limpar todos os dados de teste
          </button>
        </section>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Limpar os dados de teste?"
        message={
          <p>
            Apaga <strong className="text-ink">todas</strong> as publicações de teste (de todos os admins), com comentários, votos,
            denúncias e arquivos, e todas as notificações de teste. Nada do público é afetado.
          </p>
        }
        confirmLabel="Limpar tudo"
        busyLabel="Limpando…"
        busy={clearing}
        onConfirm={clear}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}

/** Manda uma notificação de teste (amarela) só para quem está testando. */
function TestNotification() {
  const showToast = useUI((s) => s.showToast);
  const [title, setTitle] = useState("Notificação de teste");
  const [body, setBody] = useState("Se você está lendo isto no sino, as notificações estão funcionando.");
  const [sending, setSending] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return showToast("Escreva um título.");
    setSending(true);
    const res = await adminApi.broadcast(title, body, "all", [], true);
    setSending(false);
    showToast(res.ok ? "Enviada só para você — confira o sino." : res.error);
  }

  return (
    <form onSubmit={send} className={card}>
      <h2 className="mb-1 flex items-center gap-2 font-semibold">
        <Bell size={17} className="text-gold-deep" /> Notificação de teste
      </h2>
      <p className="mb-3 text-[.84rem] text-stone">Chega só para você, em amarelo, em tempo real.</p>
      <label className={`${label} mb-2.5`}>
        Título
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="field" />
      </label>
      <label className={`${label} mb-3`}>
        Texto
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={1000} className="field resize-y" />
      </label>
      <button type="submit" disabled={sending} className="btn border-gold bg-gold-mist text-gold-deep hover:brightness-105 disabled:opacity-60">
        <FlaskConical size={14} /> {sending ? "Enviando…" : "Enviar para mim"}
      </button>
    </form>
  );
}

/** Cria um fórum de teste (só admins veem) para testar comentários, votos e denúncias. */
function TestPost() {
  const subjects = useAllSubjects();
  const addItem = useStore((s) => s.addItem);
  const showToast = useUI((s) => s.showToast);
  const [subject, setSubject] = useState("");
  const [title, setTitle] = useState("Publicação de teste");
  const [text, setText] = useState("Use esta publicação para testar comentários, votos e denúncias.");
  const [sending, setSending] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const code = subject || subjects[0]?.code;
    if (!code) return showToast("Nenhuma matéria disponível.");
    if (title.trim().length < 3) return showToast("O título precisa ter pelo menos 3 caracteres.");
    setSending(true);
    const res = await addItem({ kind: "post", subjectCode: code, title: title.trim(), text: text.trim() || "Teste", category: FORUM_TAGS[0], isTest: true });
    setSending(false);
    if (!res.ok) return showToast(res.error);
    setCreated(`/post/${res.id}`);
    showToast("Publicação de teste criada.");
  }

  return (
    <form onSubmit={create} className={card}>
      <h2 className="mb-1 flex items-center gap-2 font-semibold">
        <Plus size={17} className="text-gold-deep" /> Publicação de teste
      </h2>
      <p className="mb-3 text-[.84rem] text-stone">Um fórum que só admins veem, para testar as interações.</p>
      <label className={`${label} mb-2.5`}>
        Matéria
        <select value={subject} onChange={(e) => setSubject(e.target.value)} className="field">
          {subjects.map((s) => (
            <option key={s.code} value={s.code}>
              {s.code} — {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className={`${label} mb-2.5`}>
        Título
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="field" />
      </label>
      <label className={`${label} mb-3`}>
        Texto
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} className="field resize-y" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={sending} className="btn border-gold bg-gold-mist text-gold-deep hover:brightness-105 disabled:opacity-60">
          <FlaskConical size={14} /> {sending ? "Criando…" : "Criar publicação de teste"}
        </button>
        {created && (
          <Link href={created} className="text-[.86rem] font-medium text-blue-deep underline">
            Abrir a publicação
          </Link>
        )}
      </div>
    </form>
  );
}
