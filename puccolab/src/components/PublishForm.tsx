"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fileRejection, FILE_TYPES } from "@/lib/files";
import { CANCELED, useAllSubjects, useStore } from "@/store/useStore";
import { formatSize } from "@/lib/upload";
import { useUI } from "@/store/useUI";
import { DOC_TYPES, FORUM_TAGS } from "@/lib/data";
import { FileText, Trash2, X } from "lucide-react";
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
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  /** Andamento do envio do arquivo (0 a 1); null fora do envio. */
  const [progress, setProgress] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  function removeFile() {
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
  }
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
      abortRef.current = null;
      setSending(false);
      setProgress(null);
      setPublishBusy(false);
      setError(message === CANCELED ? "" : message);
      if (message === CANCELED) showToast("Envio cancelado. O arquivo continua escolhido; envie de novo quando quiser.");
    };
    const abort = new AbortController();
    abortRef.current = abort;
    if (isUpload) setProgress(0);
    const res = await addItem({
      kind: isUpload ? "material" : "post",
      subjectCode: code,
      title: title.trim(),
      text: finalText(),
      category,
      file: isUpload ? file : null,
      onProgress: setProgress,
      signal: abort.signal,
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
          {/* Com arquivo escolhido, o campo dá lugar ao cartão dele (com o andamento durante o envio). */}
          <input
            ref={fileRef}
            type="file"
            required
            aria-describedby="arquivo-regras"
            accept={Object.keys(FILE_TYPES).map((ext) => `.${ext}`).join(",")}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className={file ? "sr-only" : "field"}
          />
          {file && (
            <FileCard
              file={file}
              progress={progress}
              onRemove={removeFile}
              onChange={() => fileRef.current?.click()}
              onCancel={() => abortRef.current?.abort()}
            />
          )}
          <span id="arquivo-regras" className="mt-0.5 text-[.74rem] font-normal text-stone-light">
            PDF, imagem, TXT, ZIP, DOCX ou PPTX, até {MAX_FILE_MB} MB. O arquivo passa por antivírus
            e o material só aparece para a turma depois de aprovado.
          </span>
        </label>
      )}

      {error && <p className="mb-2 text-[.82rem] text-red-deep">{error}</p>}

      <button type="submit" disabled={sending} className="btn btn-primary mt-1.5 w-full justify-center">
        {sending ? (progress != null && progress < 1 ? `Enviando arquivo… ${Math.floor(progress * 100)}%` : "Publicando…") : isUpload ? "Enviar" : "Publicar"}
      </button>
    </form>
  );
}

/**
 * O arquivo escolhido: nome e tamanho, com "Trocar" e remover. Durante o envio, a barra de
 * andamento e "Cancelar envio"; quando o arquivo termina de subir, só falta gravar a publicação
 * (não dá mais para cancelar).
 */
function FileCard({
  file,
  progress,
  onRemove,
  onChange,
  onCancel,
}: {
  file: File;
  progress: number | null;
  onRemove: () => void;
  onChange: () => void;
  onCancel: () => void;
}) {
  const uploading = progress != null;
  const percent = Math.floor((progress ?? 0) * 100);
  const uploaded = uploading && progress >= 1;
  return (
    <div className="rounded-xl border border-rule bg-paper px-3 py-2.5 font-normal text-ink">
      <div className="flex items-center gap-2.5">
        <FileText size={18} className="shrink-0 text-blue-deep" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[.86rem] font-medium" title={file.name}>
            {file.name}
          </p>
          <p className="text-[.74rem] text-stone">
            {uploading
              ? uploaded
                ? "Arquivo enviado. Publicando…"
                : `${formatSize(file.size * (progress ?? 0))} de ${formatSize(file.size)} · ${percent}%`
              : formatSize(file.size)}
          </p>
        </div>
        {!uploading ? (
          <>
            <button type="button" onClick={onChange} className="shrink-0 rounded-md px-2 py-1 text-[.8rem] font-medium text-blue-deep hover:bg-surface">
              Trocar
            </button>
            <button type="button" onClick={onRemove} aria-label="Tirar o arquivo" title="Tirar o arquivo" className="shrink-0 rounded-md p-1 text-red-deep hover:bg-red-mist">
              <Trash2 size={16} />
            </button>
          </>
        ) : (
          !uploaded && (
            <button type="button" onClick={onCancel} className="shrink-0 rounded-md px-2 py-1 text-[.8rem] font-medium text-red-deep hover:bg-surface">
              Cancelar envio
            </button>
          )
        )}
      </div>
      {uploading && (
        <div
          role="progressbar"
          aria-label="Envio do arquivo"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-rule"
        >
          <div className="h-full rounded-full bg-blue transition-[width] duration-200 ease-out" style={{ width: `${percent}%` }} />
        </div>
      )}
    </div>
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
