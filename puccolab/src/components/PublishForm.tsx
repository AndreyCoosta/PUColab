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

const OTHER = "__other__";
const CODE_RE = /^[A-Z]{3}[0-9]{4}$/;
const MAX_FILE_MB = 20;

/** Formulário de "Enviar material" / "Criar fórum", dentro do overlay de publicação. */
export default function PublishForm({ kind }: { kind: "material" | "forum" }) {
  const router = useRouter();
  const subjects = useAllSubjects();
  const { addItem, ensureSubject } = useStore();
  const { showToast, closeMenu, closePublish, setPublishBusy, setPublishDirty } = useUI();
  const isUpload = kind === "material";

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [category, setCategory] = useState(isUpload ? DOC_TYPES[0] : FORUM_TAGS[0]);
  const [text, setText] = useState("");
  const textRef = useRef<HTMLTextAreaElement>(null);
  /** Põe a referência no lugar do cursor (ou no fim) e volta o foco para o texto. */
  function insertRef(item: Item) {
    const el = textRef.current;
    const token = refToken(item);
    // a posição do cursor continua guardada no campo mesmo depois de clicar na busca
    const at = el ? el.selectionStart : text.length;
    const end = el?.selectionEnd ?? at;
    const before = text.slice(0, at);
    const pad = before && !/\s$/.test(before) ? " " : "";
    const next = before + pad + token + " " + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      const pos = (before + pad + token + " ").length;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  }
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  // Trava contra envio duplo. O estado `sending` só muda na próxima renderização, então
  // dois cliques seguidos passariam os dois; a ref vale na hora.
  const sendingRef = useRef(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => titleRef.current?.focus(), []);

  // Avisa o overlay se há rascunho, para perguntar antes de descartar.
  const dirty = Boolean(title.trim() || text.trim() || file || newCode.trim() || newName.trim());
  useEffect(() => setPublishDirty(dirty), [dirty, setPublishDirty]);

  const chosen = subjects.find((x) => x.code === subject);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sendingRef.current) return;
    let code: string;
    let name: string;
    if (subject === OTHER) {
      code = newCode.trim().toUpperCase();
      name = newName.trim();
    } else {
      code = chosen?.code ?? "";
      name = chosen?.name ?? "";
    }
    if (!title.trim() || !text.trim() || !code || !name) {
      setError("Preencha título, matéria e texto.");
      return;
    }
    if (title.trim().length < 3) {
      setError("O título precisa ter pelo menos 3 caracteres.");
      return;
    }
    if (subject === OTHER && !CODE_RE.test(code)) {
      setError("Código da matéria no formato ABC1234 (3 letras e 4 números).");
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
    if (subject === OTHER) {
      const res = await ensureSubject(code, name);
      if (!res.ok) return fail(res.error);
    }
    const res = await addItem({
      kind: isUpload ? "material" : "post",
      subjectCode: code,
      title: title.trim(),
      text: text.trim(),
      category,
      file: isUpload ? file : null,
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
        {chosen || subject === OTHER ? (
          <span className="flex items-center gap-2 rounded-[10px] bg-blue-mist px-3 py-[9px] text-[.92rem] font-normal text-blue-deep">
            {chosen ? (
              <>
                <span className="font-mono text-[.8rem] font-semibold">{chosen.code}</span>
                <span className="min-w-0 truncate">{chosen.name}</span>
              </>
            ) : (
              <span>Outra matéria</span>
            )}
            <button type="button" onClick={() => setSubject("")} aria-label="Trocar matéria" className="ml-auto shrink-0 rounded p-0.5 hover:bg-surface">
              <X size={14} />
            </button>
          </span>
        ) : (
          <div className="flex flex-col gap-1.5 font-normal">
            <SubjectPicker onPick={(s) => setSubject(s.code)} aria-label="Matéria" />
            <button type="button" onClick={() => setSubject(OTHER)} className="self-start text-[.8rem] font-medium text-blue-deep hover:underline">
              + Não achei: cadastrar outra matéria
            </button>
          </div>
        )}
      </div>

      {subject === OTHER && (
        <div className="-mt-1 mb-[13px] flex flex-col rounded-lg bg-paper p-3 [&>label]:mb-2.5 [&>label:last-child]:mb-0">
          <label className={label}>
            Código da matéria
            <input type="text" value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="Ex: INF1010" className="field" />
          </label>
          <label className={label}>
            Nome da matéria
            <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ex: Estrutura de Dados" className="field" />
          </label>
        </div>
      )}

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
        <textarea
          ref={textRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
          rows={4}
          placeholder={isUpload ? "O que tem nesse material e o que ele ajuda a entender" : "Dê detalhes pra turma conseguir ajudar"}
          className="field"
        />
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

      {error && <p className="mb-2 text-[.82rem] text-red-deep">{error}</p>}

      <button type="submit" disabled={sending} className="btn btn-primary mt-1.5 w-full justify-center">
        {sending ? "Enviando…" : isUpload ? "Enviar" : "Publicar"}
      </button>
    </form>
  );
}
