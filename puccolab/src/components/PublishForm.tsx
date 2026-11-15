"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fileRejection, FILE_TYPES } from "@/lib/files";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { DOC_TYPES, FORUM_TAGS } from "@/lib/data";
import { X } from "lucide-react";
import SubjectPicker from "@/components/SubjectPicker";
import RefPicker from "@/components/RefPicker";
import { refToken } from "@/lib/refs";
import type { Item } from "@/lib/types";

const MAX_FILE_MB = 20;

/** Formulário de "Enviar material" / "Criar fórum", dentro do overlay de publicação. */
export default function PublishForm({ kind }: { kind: "material" | "forum" }) {
  const router = useRouter();
  const subjects = useAllSubjects();
  const { addItem } = useStore();
  const { showToast, closeMenu, closePublish, setPublishBusy, setPublishDirty } = useUI();
  const isUpload = kind === "material";

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState(isUpload ? DOC_TYPES[0] : FORUM_TAGS[0]);
  const [text, setText] = useState("");
  const textRef = useRef<HTMLTextAreaElement>(null);
  // Referências a outras publicações: no texto aparece só "@Título" (destacado); a marcação
  // completa (lib/refs.ts) entra no lugar dela ao publicar. Apagar o "@Título" tira a referência.
  const [refs, setRefs] = useState<{ label: string; token: string }[]>([]);
  /** Põe a referência no lugar do cursor (ou no fim) e volta o foco para o texto. */
  function insertRef(item: Item) {
    const el = textRef.current;
    const token = refToken(item);
    // mesmo título de outra publicação já citada: "@Título (2)", para não confundir as duas
    let label = refs.find((r) => r.token === token)?.label;
    if (!label) {
      const base = `@${item.title.replace(/\s+/g, " ").trim().slice(0, 80)}`;
      label = base;
      for (let n = 2; refs.some((r) => r.label === label); n++) label = `${base} (${n})`;
      setRefs([...refs, { label, token }]);
    }
    // a posição do cursor continua guardada no campo mesmo depois de clicar na busca
    const at = el ? el.selectionStart : text.length;
    const end = el?.selectionEnd ?? at;
    const before = text.slice(0, at);
    const pad = before && !/\s$/.test(before) ? " " : "";
    setText(before + pad + label + " " + text.slice(end));
    requestAnimationFrame(() => {
      const pos = (before + pad + label + " ").length;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  }
  /** Texto que vai para o banco: cada "@Título" vira a marcação da referência. */
  const finalText = () => refs.reduce((t, r) => t.split(r.label).join(r.token), text.trim());
  // O campo cresce com o texto (sem barra de rolagem), para o destaque das referências alinhar.
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);
  const [file, setFile] = useState<File | null>(null);
  const isAdmin = useStore((s) => s.user?.isAdmin ?? false);
  /** Publicação de teste (só admins): visível só para admins, para testar as funções. */
  const [isTest, setIsTest] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  // Trava contra envio duplo. O estado `sending` só muda na próxima renderização, então
  // dois cliques seguidos passariam os dois; a ref vale na hora.
  const sendingRef = useRef(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => titleRef.current?.focus(), []);

  // Avisa o overlay se há rascunho, para perguntar antes de descartar.
  const dirty = Boolean(title.trim() || text.trim() || file);
  useEffect(() => setPublishDirty(dirty), [dirty, setPublishDirty]);

  const chosen = subjects.find((x) => x.code === subject);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sendingRef.current) return;
    const code = chosen?.code ?? "";
    if (!title.trim() || !text.trim() || !code) {
      setError("Preencha título, matéria e texto.");
      return;
    }
    if (title.trim().length < 3) {
      setError("O título precisa ter pelo menos 3 caracteres.");
      return;
    }
    if (isUpload && !file) {
      setError("Anexe o arquivo do material.");
      return;
    }
    const rejection = file && fileRejection(file.name);
    if (rejection) {
      setError(rejection);
      return;
    }
    if (file && file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`O arquivo pode ter no máximo ${MAX_FILE_MB} MB.`);
      return;
    }

    sendingRef.current = true;
    setSending(true);
    setPublishBusy(true);
    setError("");
    const fail = (message: string) => {
      sendingRef.current = false;
      setSending(false);
      setPublishBusy(false);
      setError(message);
    };
    const res = await addItem({
      kind: isUpload ? "material" : "post",
      subjectCode: code,
      title: title.trim(),
      text: finalText(),
      category,
      file: isUpload ? file : null,
      isTest: isAdmin && isTest,
    });
    if (!res.ok) return fail(res.error);
    const id = res.id;

    // Sucesso: a trava não é liberada (liberar reativava o botão e cada clique criava
    // outro post); o overlay fecha e a página do post abre.
    closePublish();
    closeMenu();
    showToast(isUpload ? "Material enviado! Ele aparece para a turma depois da verificação." : "Fórum publicado!");
    router.push(isUpload ? `/material/${id}` : `/post/${id}`);
  }

  const label = "mb-[13px] flex flex-col gap-1.5 text-[.82rem] font-medium text-stone";

  return (
    <form onSubmit={submit} noValidate>
      <label className={label}>
        {isUpload ? "Título" : "Título da pergunta"}
        <input
          ref={titleRef}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          placeholder={isUpload ? "Ex: Resumo — Listas Encadeadas" : "Ex: Como funciona a recursão nesse exercício?"}
          className="field"
        />
      </label>

      {/* Busca em vez de <select>: com o catálogo inteiro da PUC são milhares de matérias. */}
      <div className={label}>
        <span>Matéria</span>
        {chosen ? (
          <span className="flex items-center gap-2 rounded-[10px] bg-blue-mist px-3 py-[9px] text-[.92rem] font-normal text-blue-deep">
            <span className="font-mono text-[.8rem] font-semibold">{chosen.code}</span>
            <span className="min-w-0 truncate">{chosen.name}</span>
            <button type="button" onClick={() => setSubject("")} aria-label="Trocar matéria" className="ml-auto shrink-0 rounded p-0.5 hover:bg-surface">
              <X size={14} />
            </button>
          </span>
        ) : (
          <div className="flex flex-col gap-1.5 font-normal">
            <SubjectPicker onPick={(s) => setSubject(s.code)} aria-label="Matéria" />
          </div>
        )}
      </div>

      <label className={label}>
        {isUpload ? "Tipo de material" : "Categoria"}
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="field">
          {(isUpload ? DOC_TYPES : FORUM_TAGS).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>

      <label className={`${label} !mb-1.5`}>
        {isUpload ? "Descrição" : "Sua pergunta ou aviso"}
        {/* Destaque das referências: uma cópia do texto atrás do campo, com "@Título" marcado. */}
        <span className="relative block font-normal">
          <span aria-hidden className="field pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap border-transparent text-transparent [overflow-wrap:break-word]">
            {highlight(text, refs.map((r) => r.label))}
          </span>
          <textarea
            ref={textRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            required
            rows={4}
            placeholder={isUpload ? "O que tem nesse material e o que ele ajuda a entender" : "Dê detalhes pra turma conseguir ajudar"}
            className="field relative block w-full resize-none overflow-hidden !bg-transparent"
          />
        </span>
      </label>
      {/* Referência a outra publicação: entra no texto onde está o cursor (lib/refs.ts). */}
      <div className="mb-[13px]">
        <RefPicker onPick={insertRef} />
      </div>

      {isUpload && (
        <label className={label}>
          Arquivo
          <input
            type="file"
            required
            aria-describedby="arquivo-regras"
            accept={Object.keys(FILE_TYPES).map((ext) => `.${ext}`).join(",")}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="field"
          />
          <span id="arquivo-regras" className="mt-0.5 text-[.74rem] font-normal text-stone-light">
            PDF, imagem, TXT, ZIP, DOCX ou PPTX, até {MAX_FILE_MB} MB. O arquivo passa por antivírus
            e o material só aparece para a turma depois de aprovado.
          </span>
        </label>
      )}

      {isAdmin && (
        <label className={`mb-3 flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-2.5 ${isTest ? "border-gold bg-gold-mist" : "border-rule"}`}>
          <input type="checkbox" checked={isTest} onChange={(e) => setIsTest(e.target.checked)} className="mt-0.5 accent-[var(--color-gold)]" />
          <span className="text-[.84rem]">
            <span className="block font-medium text-ink">Publicação de teste</span>
            <span className="block text-[.78rem] text-stone">Só admins veem. Notificações geradas por ela chegam em amarelo.</span>
          </span>
        </label>
      )}

      {error && <p className="mb-2 text-[.82rem] text-red-deep">{error}</p>}

      <button type="submit" disabled={sending} className="btn btn-primary mt-1.5 w-full justify-center">
        {sending ? "Enviando…" : isUpload ? "Enviar" : "Publicar"}
      </button>
    </form>
  );
}

/** Texto com cada "@Título" de referência marcado (fica atrás do campo de texto). */
function highlight(text: string, labels: string[]) {
  const found = labels.filter((l) => text.includes(l)).sort((a, b) => b.length - a.length);
  if (!found.length) return text + "\n";
  const re = new RegExp(`(${found.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return [
    ...text.split(re).map((part, i) =>
      found.includes(part) ? (
        <mark key={i} className="rounded-[4px] bg-blue-mist text-transparent shadow-[0_0_0_2px_var(--color-blue-mist)]">
          {part}
        </mark>
      ) : (
        part
      ),
    ),
    "\n",
  ];
}
