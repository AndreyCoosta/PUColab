"use client";

import { useEffect, useMemo, useState } from "react";
import { FlaskConical, Search, Send, Users, X } from "lucide-react";
import { adminApi, type Audience, type UserHit } from "@/lib/admin";
import { COURSES, ROLES } from "@/lib/courses";
import { useAllSubjects } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import ConfirmDialog from "@/components/ConfirmDialog";

const AUDIENCES: { id: Audience; label: string; hint: string }[] = [
  { id: "all", label: "Todos", hint: "Todas as contas da plataforma" },
  { id: "subjects", label: "Por matéria", hint: "Quem tem a matéria em “Minhas disciplinas”" },
  { id: "roles", label: "Por vínculo", hint: "Alunos, ex-alunos ou professores" },
  { id: "courses", label: "Por curso", hint: "Curso informado no cadastro" },
  { id: "users", label: "Pessoas específicas", hint: "Busque por nome ou e-mail" },
  { id: "admins", label: "Só admins", hint: "Aviso interno da moderação" },
];

const TITLE_MAX = 120;
const BODY_MAX = 1000;

/** Notificação da plataforma para todos ou para um grupo (filtros), com envio de teste para si. */
export default function BroadcastForm() {
  const showToast = useUI((s) => s.showToast);
  const subjects = useAllSubjects();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<Audience>("all");
  const [values, setValues] = useState<string[]>([]);
  /** Nome amigável dos valores escolhidos (para pessoas: nome e e-mail). */
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [count, setCount] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  const needsValues = audience !== "all" && audience !== "admins";

  // Quantas pessoas receberiam, atualizado conforme o filtro muda.
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      if (needsValues && values.length === 0) {
        if (alive) setCount(0);
        return;
      }
      const res = await adminApi.broadcastPreview(audience, values);
      if (alive) setCount(res.ok ? res.data : null);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [audience, values, needsValues]);

  function chooseAudience(a: Audience) {
    setAudience(a);
    setValues([]);
    setLabels({});
    setCount(null);
  }

  function add(value: string, label: string) {
    setValues((v) => (v.includes(value) ? v : [...v, value]));
    setLabels((l) => ({ ...l, [value]: label }));
  }
  const remove = (value: string) => setValues((v) => v.filter((x) => x !== value));
  const toggle = (value: string, label: string) => (values.includes(value) ? remove(value) : add(value, label));

  function validate() {
    if (!title.trim()) return "Escreva o título da notificação.";
    if (needsValues && values.length === 0) return "Escolha pelo menos uma opção no filtro.";
    return "";
  }

  async function sendTest() {
    if (!title.trim()) return setError("Escreva o título da notificação.");
    setError("");
    setSending(true);
    const res = await adminApi.broadcast(title, body, audience, values, true);
    setSending(false);
    if (!res.ok) return setError(res.error);
    showToast("Teste enviado só para você — confira o sino (amarelo).");
  }

  async function send() {
    setSending(true);
    const res = await adminApi.broadcast(title, body, audience, values);
    setSending(false);
    setConfirming(false);
    if (!res.ok) return setError(res.error);
    setSent(`Notificação enviada para ${res.data} ${res.data === 1 ? "pessoa" : "pessoas"}.`);
    setTitle("");
    setBody("");
  }

  return (
    <div className="grid gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_280px]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const problem = validate();
          setError(problem);
          setSent(null);
          if (!problem) setConfirming(true);
        }}
        noValidate
        className="rounded-xl border border-rule bg-surface p-5"
      >
        <label className="mb-3 flex flex-col gap-1.5 text-[.82rem] font-medium text-stone">
          Título
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={TITLE_MAX} placeholder="Ex.: Manutenção no sábado às 22h" className="field" />
          <span className="self-end text-[.72rem] font-normal text-stone-light">{title.length}/{TITLE_MAX}</span>
        </label>
        <label className="mb-4 flex flex-col gap-1.5 text-[.82rem] font-medium text-stone">
          <span>
            Texto <span className="font-normal text-stone-light">(opcional)</span>
          </span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={BODY_MAX} className="field resize-y" />
          <span className="self-end text-[.72rem] font-normal text-stone-light">{body.length}/{BODY_MAX}</span>
        </label>

        <fieldset className="mb-4">
          <legend className="mb-2 text-[.82rem] font-medium text-stone">Para quem</legend>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {AUDIENCES.map((a) => (
              <label
                key={a.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 ${audience === a.id ? "border-blue bg-blue-mist" : "border-rule hover:bg-paper"}`}
              >
                <input type="radio" name="audience" checked={audience === a.id} onChange={() => chooseAudience(a.id)} className="mt-1 accent-[var(--color-blue)]" />
                <span>
                  <span className="block text-[.88rem] font-medium">{a.label}</span>
                  <span className="block text-[.76rem] leading-snug text-stone">{a.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {audience === "subjects" && (
          <Picker
            placeholder="Buscar matéria por código ou nome"
            options={subjects.map((s) => ({ value: s.code, label: `${s.code} — ${s.name}` }))}
            chosen={values}
            onToggle={toggle}
          />
        )}
        {audience === "courses" && (
          <Picker placeholder="Buscar curso" options={COURSES.map((c) => ({ value: c, label: c }))} chosen={values} onToggle={toggle} />
        )}
        {audience === "roles" && (
          <div className="mb-4 flex flex-wrap gap-2">
            {ROLES.map((r) => (
              <label key={r.value} className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[.86rem] ${values.includes(r.value) ? "border-blue bg-blue-mist text-blue-deep" : "border-rule"}`}>
                <input type="checkbox" checked={values.includes(r.value)} onChange={() => toggle(r.value, r.label)} className="accent-[var(--color-blue)]" />
                {r.label}
              </label>
            ))}
          </div>
        )}
        {audience === "users" && <UserPicker chosen={values} labels={labels} onAdd={add} onRemove={remove} />}

        {needsValues && values.length > 0 && audience !== "roles" && (
          <div className="mb-4 flex flex-wrap gap-1.5">
            {values.map((v) => (
              <span key={v} className="flex items-center gap-1 rounded-full bg-blue-mist py-1 pl-3 pr-1.5 text-[.8rem] text-blue-deep">
                {labels[v] ?? v}
                <button type="button" onClick={() => remove(v)} aria-label={`Tirar ${labels[v] ?? v}`} className="rounded-full p-0.5 hover:bg-blue/15">
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}

        {error && <p className="mb-3 text-[.84rem] text-red-deep">{error}</p>}
        {sent && <p className="mb-3 rounded-lg bg-green-mist px-3 py-2 text-[.86rem] text-green-deep">{sent}</p>}

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={sending} className="btn btn-primary disabled:opacity-60">
            <Send size={14} /> Enviar
          </button>
          <button
            type="button"
            onClick={sendTest}
            disabled={sending}
            title="Vai só para você, marcada como teste (amarela)"
            className="btn border-gold bg-gold-mist text-gold-deep hover:brightness-105 disabled:opacity-60"
          >
            <FlaskConical size={14} /> Enviar teste para mim
          </button>
          <span className="ml-auto flex items-center gap-1.5 text-[.84rem] text-stone">
            <Users size={15} />
            {count === null ? "Calculando…" : `Vai para ${count} ${count === 1 ? "pessoa" : "pessoas"}`}
          </span>
        </div>
      </form>

      <aside className="rounded-xl border border-rule bg-surface p-4 text-[.84rem] leading-relaxed text-stone">
        <p className="mb-2 font-semibold text-ink">Como funciona</p>
        <ul className="list-disc space-y-1.5 pl-4">
          <li>Chega no sino como “PUColab”, para cada pessoa do público escolhido.</li>
          <li>Quem desligou os avisos da plataforma nas preferências não recebe (o número acima conta todos).</li>
          <li>“Enviar teste para mim” manda só para você, em amarelo, para conferir o texto e a entrega.</li>
        </ul>
      </aside>

      <ConfirmDialog
        open={confirming}
        title="Enviar esta notificação?"
        message={
          <>
            <p>
              <strong className="text-ink">“{title.trim()}”</strong>
            </p>
            <p>
              Vai para {count ?? "…"} {count === 1 ? "pessoa" : "pessoas"}. Depois de enviada, não dá para desfazer.
            </p>
          </>
        }
        confirmLabel="Enviar"
        busyLabel="Enviando…"
        busy={sending}
        onConfirm={send}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}

/** Lista com busca e caixas de marcar (matérias, cursos). */
function Picker({
  placeholder,
  options,
  chosen,
  onToggle,
}: {
  placeholder: string;
  options: { value: string; label: string }[];
  chosen: string[];
  onToggle: (value: string, label: string) => void;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const needle = fold(q.trim());
    return options.filter((o) => !needle || fold(o.label).includes(needle)).slice(0, 60);
  }, [q, options]);
  return (
    <div className="mb-3 rounded-xl border border-rule">
      <div className="flex items-center gap-2 border-b border-rule px-3">
        <Search size={15} className="text-stone-light" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="w-full bg-transparent py-2.5 text-[.88rem] outline-none" />
      </div>
      <ul className="max-h-56 overflow-y-auto p-1">
        {shown.map((o) => (
          <li key={o.value}>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[.86rem] hover:bg-paper">
              <input type="checkbox" checked={chosen.includes(o.value)} onChange={() => onToggle(o.value, o.label)} className="accent-[var(--color-blue)]" />
              {o.label}
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="px-2.5 py-2 text-[.84rem] text-stone-light">Nada encontrado.</li>}
      </ul>
    </div>
  );
}

/** Busca de pessoas por nome ou e-mail (função do banco só para admins). */
function UserPicker({
  chosen,
  labels,
  onAdd,
  onRemove,
}: {
  chosen: string[];
  labels: Record<string, string>;
  onAdd: (value: string, label: string) => void;
  onRemove: (value: string) => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<UserHit[]>([]);

  useEffect(() => {
    let alive = true;
    const term = q.trim();
    const t = setTimeout(async () => {
      if (term.length < 2) {
        if (alive) setHits([]);
        return;
      }
      const res = await adminApi.searchUsers(term);
      if (alive) setHits(res.ok ? res.data : []);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <div className="mb-3 rounded-xl border border-rule">
      <div className="flex items-center gap-2 border-b border-rule px-3">
        <Search size={15} className="text-stone-light" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou e-mail (pelo menos 2 letras)" className="w-full bg-transparent py-2.5 text-[.88rem] outline-none" />
      </div>
      <ul className="max-h-56 overflow-y-auto p-1">
        {hits.map((u) => {
          const label = `${u.display_name ?? "Sem nome"} (${u.email})`;
          const picked = chosen.includes(u.id);
          return (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => (picked ? onRemove(u.id) : onAdd(u.id, labels[u.id] ?? label))}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[.86rem] hover:bg-paper ${picked ? "text-blue-deep" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{u.display_name ?? "Sem nome"}</span>
                  <span className="block truncate text-[.76rem] text-stone">{u.email}</span>
                </span>
                <span className="shrink-0 text-[.76rem]">{picked ? "Escolhido ✓" : "Adicionar"}</span>
              </button>
            </li>
          );
        })}
        {q.trim().length >= 2 && hits.length === 0 && <li className="px-2.5 py-2 text-[.84rem] text-stone-light">Ninguém encontrado.</li>}
      </ul>
    </div>
  );
}
