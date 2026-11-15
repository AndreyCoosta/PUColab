"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, X } from "lucide-react";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useCalendar, type Editor, type EventInput } from "@/store/useCalendar";
import { useUI } from "@/store/useUI";
import { canManageCalendar, type CalendarKind, type Recurrence } from "@/lib/types";
import { EVENT_KINDS, parseLocal, recurrenceOptions, toDateInput, toTimeInput } from "@/lib/calendar";
import ComboField from "@/components/ComboField";
import LabelInput from "@/components/LabelInput";
import Checkbox from "@/components/Checkbox";
import DateField from "@/components/DateField";
import TimeField from "@/components/TimeField";
import ConfirmDialog from "@/components/ConfirmDialog";

const DAY = 86_400_000;

/**
 * Painel de evento do calendário, aberto por cima da página como o de Publicar. Campos no estilo
 * do Google Agenda: título, tipo, disciplina, início e fim (com dia inteiro e vários dias),
 * repetição com término, local, link de videochamada e descrição. A cor é a do tipo.
 * Também edita e apaga.
 */
export default function EventDialog() {
  const editor = useCalendar((s) => s.editor);
  if (!editor) return null;
  // key: formulário novo a cada abertura
  return <EventPanel key={editor.mode === "edit" ? editor.event.id : editor.date.getTime()} editor={editor} />;
}

/** Valores iniciais do formulário a partir do evento (editar) ou do dia escolhido (criar). */
function initialValues(editor: Editor) {
  if (editor.mode === "edit") {
    const e = editor.event;
    const start = new Date(e.startsAt);
    const rawEnd = e.endsAt ? new Date(e.endsAt) : new Date(start.getTime() + (e.allDay ? DAY : 3_600_000));
    // dia inteiro guarda o fim como meia-noite do dia seguinte; no formulário, o último dia
    const end = e.allDay ? new Date(rawEnd.getTime() - DAY) : rawEnd;
    return {
      title: e.title ?? "",
      kind: e.kind,
      subject: e.subjectCode ?? "",
      dept: e.dept ?? "",
      allDay: e.allDay,
      startDate: toDateInput(start),
      startTime: e.allDay ? "14:00" : toTimeInput(start),
      endDate: toDateInput(end),
      endTime: e.allDay ? "15:00" : toTimeInput(end),
      recurrence: e.recurrence,
      until: e.recurrenceUntil ?? "",
      location: e.location ?? "",
      meetingUrl: e.meetingUrl ?? "",
      description: e.description ?? "",
    };
  }
  const day = toDateInput(editor.date);
  return {
    title: "",
    kind: "prova" as CalendarKind,
    subject: "",
    dept: "",
    allDay: false,
    startDate: day,
    startTime: "14:00",
    endDate: day,
    endTime: "16:00",
    recurrence: "none" as Recurrence,
    until: "",
    location: "",
    meetingUrl: "",
    description: "",
  };
}

function EventPanel({ editor }: { editor: Editor }) {
  const { add, update, remove, closeEditor } = useCalendar();
  const subjects = useAllSubjects();
  const user = useStore((s) => s.user);
  const mySubjects = useStore((s) => s.mySubjects);
  const showToast = useUI((s) => s.showToast);
  const isAdmin = !!user?.isAdmin;
  const mine = subjects.filter((s) => mySubjects.includes(s.code));
  // Departamentos: o admin escolhe qualquer um; o professor, os dele (cadastro).
  const allDepts = useMemo(() => [...new Set(subjects.map((s) => s.dept))].sort((a, b) => a.localeCompare(b)), [subjects]);
  const myDepts = user?.departments ?? [];
  const editing = editor.mode === "edit";

  const [v, setV] = useState(() => initialValues(editor));
  const isActivity = v.kind === "aula";
  // Disciplina escolhida (pelo código ou pelo texto "CÓDIGO · Nome" da lista) e departamento.
  const typedSubject = v.subject.trim().toUpperCase();
  const chosenSubject = typedSubject
    ? (isAdmin ? subjects : mine).find((s) => s.code === typedSubject || `${s.code} · ${s.name}`.toUpperCase() === typedSubject)
    : undefined;
  const chosenDept = (isAdmin ? allDepts : myDepts).find((d) => d.toLowerCase() === v.dept.trim().toLowerCase());
  // Ao criar: avisar quem cursa a disciplina (notificação na hora).
  const [notify, setNotify] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Confirmações no visual do site (no lugar do aviso do navegador).
  const [confirm, setConfirm] = useState<"delete" | "discard" | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  function patch(p: Partial<typeof v>) {
    setV((cur) => ({ ...cur, ...p }));
    setDirty(true);
    setError("");
  }

  // Abre com o foco no título e devolve o foco ao fechar.
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    titleRef.current?.focus();
    return () => back?.focus();
  }, []);

  function requestClose() {
    if (busy) return;
    if (confirm) return; // a confirmação aberta cuida do próprio Esc
    if (dirty) return setConfirm("discard");
    closeEditor();
  }
  // Esc ouvido na página inteira, sempre com a versão atual de requestClose.
  const closeRef = useRef(requestClose);
  useEffect(() => {
    closeRef.current = requestClose;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && closeRef.current();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Como no Google: mudar o início leva o fim junto, mantendo a duração.
  // Último início válido: enquanto digita a hora ("9", "93"...) ela fica inválida por um
  // instante, e o término só deve andar quando a hora nova estiver completa.
  const lastStart = useRef(parseLocal(v.startDate, v.allDay ? "00:00" : v.startTime));
  function moveStart(date: string, time: string) {
    const oldStart = lastStart.current;
    const oldEnd = parseLocal(v.endDate, v.allDay ? "00:00" : v.endTime);
    const newStart = parseLocal(date, v.allDay ? "00:00" : time);
    if (newStart) lastStart.current = newStart;
    if (oldStart && oldEnd && newStart) {
      const end = new Date(newStart.getTime() + Math.max(0, oldEnd.getTime() - oldStart.getTime()));
      return patch({ startDate: date, startTime: time, endDate: toDateInput(end), endTime: v.allDay ? v.endTime : toTimeInput(end) });
    }
    patch({ startDate: date, startTime: time });
  }


  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (busy) return;
    if (!v.title.trim()) return setError("Dê um título ao evento.");

    // Atividade complementar é do departamento; os outros tipos, de uma disciplina.
    let code: string | null = null;
    let dept: string | null = null;
    if (isActivity) {
      dept = chosenDept ?? null;
      if (!dept) return setError(isAdmin ? "Escolha o departamento da atividade." : "Escolha um dos seus departamentos.");
    } else {
      const typed = v.subject.trim().toUpperCase();
      code = chosenSubject?.code ?? null;
      if (!isAdmin && !code) return setError("Escolha uma das suas disciplinas.");
      if (typed && !code) return setError("Escolha uma disciplina da lista (ou deixe em branco).");
    }

    const start = parseLocal(v.startDate, v.allDay ? "00:00" : v.startTime);
    const endBase = parseLocal(v.endDate, v.allDay ? "00:00" : v.endTime);
    if (!start) return setError("Confira a data e a hora de início.");
    if (!endBase) return setError("Confira a data e a hora de término.");
    const end = v.allDay ? new Date(endBase.getTime() + DAY) : endBase;
    if (end <= start) return setError(v.allDay ? "O último dia não pode ser antes do primeiro." : "O término precisa ser depois do início.");
    if (v.recurrence !== "none" && v.until && v.until < v.startDate) return setError("A repetição precisa terminar depois do início.");
    const url = v.meetingUrl.trim();
    if (url && !/^https?:\/\/\S+$/i.test(url)) return setError("O link da videochamada precisa começar com http:// ou https://.");

    const input: EventInput = {
      subjectCode: code,
      dept,
      kind: v.kind,
      title: v.title.trim(),
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      allDay: v.allDay,
      recurrence: v.recurrence,
      recurrenceUntil: v.recurrence !== "none" && v.until ? v.until : null,
      location: v.location.trim() || null,
      description: v.description.trim() || null,
      meetingUrl: url || null,
      color: null, // a cor é sempre a do tipo
    };
    setBusy(true);
    const res = editing ? await update(editor.event.id, input) : await add(input, notify && !!(code || dept));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    showToast(editing ? "Evento atualizado." : "Evento criado no calendário.");
    closeEditor();
  }

  async function del() {
    if (!editing || busy) return;
    setBusy(true);
    const res = await remove(editor.event.id);
    setBusy(false);
    setConfirm(null);
    if (!res.ok) return setError(res.error);
    showToast("Evento apagado.");
    closeEditor();
  }

  // Tab fica preso dentro do painel.
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "Tab" || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled])');
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const startForLabels = parseLocal(v.startDate) ?? new Date();
  const noSubjects = !isAdmin && mine.length === 0 && myDepts.length === 0;

  return (
    <div
      className="fixed inset-0 z-300 flex items-start justify-center overflow-y-auto bg-[rgba(10,12,16,.55)] px-4 py-[6vh]"
      onMouseDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="w-full max-w-[560px] rounded-2xl border border-rule bg-surface px-[22px] pb-6 pt-5 shadow-card outline-none"
      >
        <div className="mb-4 flex items-start gap-2">
          <h2 id="event-title" className="min-w-0 flex-1 text-[1.2rem] font-semibold">
            {editing ? "Editar evento" : "Criar evento"}
          </h2>
          <button type="button" onClick={requestClose} disabled={busy} aria-label="Fechar" className="-mr-1.5 rounded-md p-1 text-stone hover:bg-paper disabled:opacity-40">
            <X size={18} />
          </button>
        </div>

        {!canManageCalendar(user) ? (
          <p className="text-[.92rem] text-stone">Só professores e admins criam eventos no calendário.</p>
        ) : noSubjects ? (
          <p className="text-[.92rem] text-stone">
            Você ainda não tem disciplinas nem departamentos no seu perfil. Professores só criam eventos para as disciplinas que lecionam e atividades complementares dos seus departamentos.
          </p>
        ) : (
          <form onSubmit={save} noValidate className="grid gap-4">
            {/* Título grande, como o "Adicionar título" do Google */}
            <input
              ref={titleRef}
              type="text"
              value={v.title}
              onChange={(e) => patch({ title: e.target.value })}
              maxLength={120}
              placeholder="Adicionar título"
              aria-label="Título"
              className="w-full border-b-2 border-rule bg-transparent pb-2 text-[1.35rem] font-medium outline-none placeholder:text-stone-light focus:border-blue"
            />

            <div role="radiogroup" aria-label="Tipo" className="flex flex-wrap gap-1.5">
              {EVENT_KINDS.map((k) => (
                <button
                  key={k.value}
                  type="button"
                  role="radio"
                  aria-checked={v.kind === k.value}
                  onClick={() => patch({ kind: k.value })}
                  className={`rounded-full px-3 py-1.5 text-[.82rem] font-medium transition-[background-color,color,box-shadow] duration-300 ease-out ${
                    v.kind === k.value ? k.chip : "bg-chip text-ink hover:brightness-110"
                  }`}
                >
                  {/* A bolinha fica sempre (só muda de cor), para o botão não mudar de largura ao trocar. */}
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className="size-2 rounded-full transition-colors duration-300 ease-out"
                      style={{ background: v.kind === k.value ? "rgb(255 255 255 / .9)" : k.color }}
                    />
                    {k.label}
                  </span>
                </button>
              ))}
            </div>

            {/* Atividade complementar é do departamento; os outros tipos, de uma disciplina. */}
            {isActivity ? (
              <ComboField
                key="dept"
                label="Departamento"
                value={v.dept}
                onChange={(d) => patch({ dept: d })}
                options={(isAdmin ? allDepts : myDepts).map((d) => ({ value: d, label: d }))}
                allowCustom={isAdmin}
              />
            ) : (
              <ComboField
                key="subject"
                label={isAdmin ? "Disciplina (opcional)" : "Disciplina"}
                value={v.subject}
                onChange={(s) => patch({ subject: s })}
                options={(isAdmin ? subjects : mine).map((s) => ({ value: s.code, label: `${s.code} · ${s.name}` }))}
                allowCustom={isAdmin}
              />
            )}

            <div className="grid gap-3">
              <div className={`grid gap-2 ${v.allDay ? "grid-cols-1" : "grid-cols-[1.4fr_1fr]"}`}>
                <DateField label={v.allDay ? "Primeiro dia" : "Data de início"} value={v.startDate} onChange={(d) => moveStart(d, v.startTime)} />
                {!v.allDay && <TimeField label="Início" value={v.startTime} onChange={(t) => moveStart(v.startDate, t)} />}
              </div>
              <div className={`grid gap-2 ${v.allDay ? "grid-cols-1" : "grid-cols-[1.4fr_1fr]"}`}>
                <DateField label={v.allDay ? "Último dia" : "Data de término"} value={v.endDate} min={v.startDate} onChange={(d) => patch({ endDate: d })} />
                {!v.allDay && <TimeField label="Término" value={v.endTime} onChange={(t) => patch({ endTime: t })} />}
              </div>
              <Checkbox
                label="Dia inteiro"
                checked={v.allDay}
                onChange={(c) => {
                  lastStart.current = parseLocal(v.startDate, c ? "00:00" : v.startTime);
                  patch({ allDay: c });
                }}
              />
            </div>

            <div className={`grid gap-2 ${v.recurrence !== "none" ? "sm:grid-cols-[1.4fr_1fr]" : ""}`}>
              <ComboField label="Repetir" value={v.recurrence} onChange={(r) => patch({ recurrence: r as Recurrence })} options={recurrenceOptions(startForLabels)} />
              {v.recurrence !== "none" && (
                <DateField label="Termina em (opcional)" value={v.until} min={v.startDate} clearable onChange={(d) => patch({ until: d })} />
              )}
            </div>

            <LabelInput label="Local (opcional)" type="text" value={v.location} onChange={(e) => patch({ location: e.target.value })} maxLength={120} />
            <LabelInput
              label="Link da videochamada (opcional)"
              type="url"
              value={v.meetingUrl}
              onChange={(e) => patch({ meetingUrl: e.target.value })}
              maxLength={500}
            />

            {/* Aviso aos alunos: só ao criar. Atividade: alunos dos cursos do departamento; senão, da disciplina. */}
            {!editing && isActivity && chosenDept && (
              <div className="rounded-xl bg-paper px-3.5 py-3">
                <Checkbox label={`Notificar os alunos dos cursos de ${chosenDept}`} checked={notify} onChange={setNotify} />
                <p className="mt-1.5 pl-[28px] text-[.78rem] text-stone">Alunos de um curso deste departamento recebem na hora, no sino.</p>
              </div>
            )}
            {!editing && !isActivity && chosenSubject && (
              <div className="rounded-xl bg-paper px-3.5 py-3">
                <Checkbox label={`Notificar os alunos de ${chosenSubject.name}`} checked={notify} onChange={setNotify} />
                <p className="mt-1.5 pl-[28px] text-[.78rem] text-stone">
                  {v.kind === "prova" || v.kind === "entrega"
                    ? "Além disso, eles recebem lembretes automáticos 7 dias antes, na véspera e no dia."
                    : "Quem tem a disciplina em “Minhas disciplinas” recebe na hora, no sino."}
                </p>
              </div>
            )}
            {editing && chosenSubject && (v.kind === "prova" || v.kind === "entrega") && (
              <p className="-mt-1 text-[.78rem] text-stone">
                Os alunos de {chosenSubject.name} recebem lembretes automáticos 7 dias antes, na véspera e no dia.
              </p>
            )}

            <textarea
              value={v.description}
              onChange={(e) => patch({ description: e.target.value })}
              maxLength={2000}
              rows={3}
              placeholder="Adicionar descrição"
              aria-label="Descrição"
              className="w-full resize-y rounded-xl border border-rule bg-transparent px-3.5 py-3 text-[.92rem] outline-none placeholder:text-stone hover:border-stone-light focus:border-blue"
            />

            {error && (
              <p role="alert" className="text-[.85rem] text-red-deep">
                {error}
              </p>
            )}

            <div className="flex items-center gap-2">
              {editing && (
                <button type="button" onClick={() => setConfirm("delete")} disabled={busy} className="btn btn-ghost text-red-deep">
                  <Trash2 size={15} /> Apagar
                </button>
              )}
              <button type="button" onClick={requestClose} disabled={busy} className="btn btn-ghost ml-auto">
                Cancelar
              </button>
              <button type="submit" disabled={busy} className="btn btn-primary min-w-[110px] justify-center">
                {busy ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </form>
        )}
      </div>
      <ConfirmDialog
        open={confirm === "delete"}
        title={editing && editor.event.recurrence !== "none" ? "Apagar este evento e as repetições?" : "Apagar este evento?"}
        message={
          <p>
            <strong className="text-ink">
              {editing && editor.event.recurrence !== "none"
                ? "Todas as datas em que ele se repete somem do calendário."
                : "Ele some do calendário de todo mundo."}
            </strong>{" "}
            Não dá para desfazer.
          </p>
        }
        confirmLabel="Apagar evento"
        busyLabel="Apagando…"
        busy={busy}
        onConfirm={del}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "discard"}
        title="Descartar as alterações?"
        message={<p>O que você preencheu neste evento vai ser perdido.</p>}
        confirmLabel="Descartar"
        onConfirm={() => {
          setConfirm(null);
          closeEditor();
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
