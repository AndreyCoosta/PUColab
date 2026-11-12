"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, MailCheck, Plus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAllSubjects, useStore } from "@/store/useStore";
import type { Subject } from "@/lib/types";
import { useUI } from "@/store/useUI";
import { authMessage } from "@/lib/auth";
import { COURSES, PERIOD_OPTIONS, ROLES, type Role } from "@/lib/courses";
import ComboField from "@/components/ComboField";
import LabelInput from "@/components/LabelInput";

const MAX_DEPTS = 10;
const MAX_SUBJECTS = 40;

type Step = "role" | "name" | "course" | "departments" | "subjects" | "access";

const STEP_TITLES: Record<Step, string> = {
  role: "Qual o seu vínculo com a PUC?",
  name: "Como você quer aparecer?",
  course: "Seu curso",
  departments: "Seus departamentos",
  subjects: "Disciplinas que você leciona",
  access: "E-mail e senha",
};

function titleOf(s: Step, role: Role) {
  return s === "subjects" && role === "aluno" ? "Suas disciplinas" : STEP_TITLES[s];
}

/** Disciplina no currículo do curso e o período recomendado (tabela course_subjects). */
type CurriculumRow = { subject_code: string; period: number | null };

/** Etapas de cada vínculo: o formulário vai de cartão em cartão. */
function stepsFor(role: Role): Step[] {
  if (role === "professor") return ["role", "name", "departments", "subjects", "access"];
  if (role === "aluno") return ["role", "name", "course", "subjects", "access"];
  return ["role", "name", "course", "access"];
}

/**
 * Criação de conta em etapas (um cartão por etapa), em tela cheia. As bolinhas no canto mostram
 * o progresso; as etapas já vistas podem ser reabertas por elas ou pelo botão Voltar.
 */
export default function SignupForm({ next }: { next: string }) {
  const router = useRouter();
  const user = useStore((s) => s.user);
  const subjects = useAllSubjects();
  const hydrated = useUI((s) => s.hydrated);

  const [role, setRole] = useState<Role>("aluno");
  const [name, setName] = useState("");
  const [course, setCourse] = useState("");
  const [period, setPeriod] = useState("");
  // Uma linha por departamento; "" é uma linha ainda sem escolha.
  const [depts, setDepts] = useState<string[]>([""]);
  const [codes, setCodes] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  // Currículo do curso digitado; null enquanto carrega.
  const [curriculum, setCurriculum] = useState<CurriculumRow[] | null>(null);
  // Curso e período cujas disciplinas já foram marcadas: voltar e avançar não desfaz o que a pessoa mudou.
  const prefilled = useRef("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const steps = stepsFor(role);
  const [index, setIndex] = useState(0);
  const [reached, setReached] = useState(0); // etapa mais adiante já aberta
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index === steps.length - 1;
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, router, next]);

  // Ao trocar de etapa, o foco vai para o primeiro campo do cartão novo (não ao abrir a página).
  // Compara com a etapa anterior (e não com "já abriu"): o React em modo dev roda efeitos duas vezes.
  const shownIndex = useRef(index);
  useEffect(() => {
    if (shownIndex.current === index) return;
    shownIndex.current = index;
    const el = cardRef.current?.querySelector<HTMLElement>("input:not([type=checkbox]), [role=radio][aria-checked=true], [role=radio], button[aria-pressed]");
    el?.focus();
  }, [index]);

  // Aluno: ao abrir a etapa de disciplinas, busca o currículo do curso e marca as do período.
  useEffect(() => {
    if (step !== "subjects" || role !== "aluno") return;
    const key = `${course.trim().toLowerCase()}|${period}`;
    let alive = true;
    createClient()
      .from("course_subjects")
      .select("subject_code, period")
      .ilike("course", course.trim().replace(/[\\%_]/g, "\\$&"))
      .then(({ data }) => {
        if (!alive) return;
        const rows = (data ?? []) as CurriculumRow[];
        setCurriculum(rows);
        if (prefilled.current !== key) {
          prefilled.current = key;
          setCodes(rows.filter((r) => String(r.period) === period).map((r) => r.subject_code));
        }
      });
    return () => {
      alive = false;
    };
  }, [step, role, course, period]);

  const allDepts = useMemo(() => [...new Set(subjects.map((s) => s.dept))].sort((a, b) => a.localeCompare(b)), [subjects]);
  const q = filter.trim().toLowerCase();
  const matches = (s: Subject) => s.code.toLowerCase().includes(q) || s.name.toLowerCase().includes(q);
  // Professor: disciplinas dos departamentos escolhidos. Aluno: as do currículo do curso, por período;
  // filtrando, procura em todas (para achar optativas e disciplinas de outros cursos).
  const periodOf = new Map((curriculum ?? []).map((r) => [r.subject_code, r.period]));
  const baseSubjects =
    role === "professor"
      ? subjects.filter((s) => depts.includes(s.dept))
      : periodOf.size
        ? subjects.filter((s) => periodOf.has(s.code)).sort((a, b) => (periodOf.get(a.code) ?? 99) - (periodOf.get(b.code) ?? 99) || a.code.localeCompare(b.code))
        : subjects;
  const shownSubjects = q ? (role === "professor" ? baseSubjects : subjects).filter(matches) : baseSubjects;

  // Nome oficial do curso digitado (sem diferença de maiúsculas), ou null se não está na lista.
  const courseName = COURSES.find((c) => c.toLowerCase() === course.trim().toLowerCase()) ?? null;

  /** Motivo para não sair da etapa, ou null se está completa. */
  function problem(s: Step): string | null {
    if (s === "name" && !name.trim()) return "Informe seu nome.";
    if (s === "course" && !course.trim()) return "Informe o seu curso.";
    if (s === "course" && !courseName) return "Escolha um curso da lista.";
    if (s === "course" && role === "aluno" && !period) return "Escolha o período em que você está.";
    if (s === "departments" && chosenDepts.length === 0) return "Escolha pelo menos um departamento.";
    if (s === "access" && !email.trim()) return "Informe o seu e-mail.";
    if (s === "access" && password.length < 6) return "A senha precisa ter pelo menos 6 caracteres.";
    return null;
  }

  /** Vai para a etapa i: para trás sempre; para frente só passando por etapas completas. */
  function goTo(i: number) {
    setError("");
    if (i <= index) return setIndex(i);
    for (let k = index; k < i; k++) {
      const p = problem(steps[k]);
      if (p) {
        setIndex(k);
        return setError(p);
      }
    }
    setIndex(i);
    setReached((r) => Math.max(r, i));
  }

  function chooseRole(r: Role) {
    if (r !== role) {
      setReached(0); // as etapas seguintes mudam com o vínculo
      setCodes([]);
      prefilled.current = "";
    }
    setRole(r);
    setError("");
  }

  const chosenDepts = depts.filter(Boolean);

  /** Ao tirar um departamento, tira também as disciplinas dele que estavam marcadas. */
  function dropCodesOf(rows: string[], removed: string) {
    if (removed && !rows.includes(removed)) setCodes((cur) => cur.filter((c) => subjects.find((s) => s.code === c)?.dept !== removed));
  }

  function setDeptAt(i: number, d: string) {
    const rows = depts.map((x, k) => (k === i ? d : x));
    setDepts(rows);
    dropCodesOf(rows, depts[i]);
    setError("");
  }

  function removeDeptAt(i: number) {
    const rows = depts.filter((_, k) => k !== i);
    setDepts(rows.length ? rows : [""]);
    dropCodesOf(rows, depts[i]);
  }

  const canAddDept = depts.length < MAX_DEPTS && depts.every(Boolean) && chosenDepts.length < allDepts.length;

  function toggleCode(c: string) {
    setCodes(codes.includes(c) ? codes.filter((x) => x !== c) : codes.length < MAX_SUBJECTS ? [...codes, c] : codes);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!last) return goTo(index + 1); // Enter avança de etapa
    if (sending) return;
    const p = problem("access");
    if (p) return setError(p);

    // Os dados do vínculo vão nos metadados; o trigger do banco grava no perfil e as disciplinas
    // em user_subjects (migrações 0009 e 0012).
    const data: Record<string, unknown> = { display_name: name.trim().slice(0, 40), role };
    if (role !== "professor") data.course = courseName;
    if (role === "aluno") {
      data.period = period;
      data.subject_codes = codes;
    }
    if (role === "professor") {
      data.departments = chosenDepts;
      data.subject_codes = codes;
    }

    setSending(true);
    setError("");
    const { data: res, error } = await createClient().auth.signUp({
      email: email.trim(),
      password,
      options: { data, emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}` },
    });
    setSending(false);
    if (error) return setError(authMessage(error.message));
    if (!res.session) setDone(true); // com sessão, o redirecionamento acontece pelo efeito acima
  }

  const brand = (
    <Link href="/" className="mb-6 flex items-center justify-center gap-[9px]">
      <span className="flex size-[34px] items-center justify-center rounded-[10px] bg-blue font-mono text-[.8rem] font-semibold text-white">PUC</span>
      <span className="font-display text-[1.3rem] font-bold tracking-[-.01em] text-blue-deep">PUColab</span>
    </Link>
  );

  if (done) {
    return (
      <div className="mx-auto max-w-[460px]">
        {brand}
        <div className="rounded-2xl border border-rule bg-surface px-6 py-8 text-center">
          <MailCheck size={36} className="mx-auto text-blue-deep" />
          <h1 className="mt-3 text-[1.35rem] font-semibold">Conta criada!</h1>
          <p className="mt-2 text-[.92rem] text-stone">
            Enviamos um link de confirmação para <strong className="text-ink">{email.trim()}</strong>. Abra o e-mail para ativar a conta.
          </p>
          <Link href={`/login?next=${encodeURIComponent(next)}`} className="btn btn-primary mt-6 w-full justify-center">
            Ir para o login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[460px]">
      {brand}

      {/* Digitar em qualquer campo apaga o erro anterior. */}
      <form onSubmit={submit} onInput={() => error && setError("")} noValidate>
        <div ref={cardRef} className="rounded-2xl border border-rule bg-surface px-6 pb-6 pt-5">
          {/* Cabeçalho do cartão: etapa atual e as bolinhas de progresso, no canto. */}
          <div className="mb-5 flex items-center justify-between gap-3">
            <span className="text-[.8rem] font-medium text-stone">
              Criar conta · etapa {index + 1} de {steps.length}
            </span>
            <nav aria-label="Etapas do cadastro" className="flex items-center gap-1.5">
              {steps.map((s, i) => {
                const canOpen = i <= reached;
                // Preenchida: etapas antes da atual. Ao voltar, as da frente ficam cinza (mas reabrem).
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => canOpen && goTo(i)}
                    disabled={!canOpen}
                    aria-current={i === index ? "step" : undefined}
                    aria-label={`Etapa ${i + 1}: ${titleOf(s, role)}`}
                    className={`rounded-full transition-all duration-200 ${
                      i === index ? "h-2.5 w-6 bg-blue" : i < index ? "size-2.5 bg-blue/60 hover:bg-blue" : canOpen ? "size-2.5 bg-rule hover:bg-stone-light" : "size-2.5 bg-rule"
                    } disabled:cursor-default focus-visible:outline-offset-4`}
                  />
                );
              })}
            </nav>
          </div>

          <h1 className="mb-5 text-[1.35rem] font-semibold leading-tight">{titleOf(step, role)}</h1>

          {step === "role" && (
            <div role="radiogroup" aria-label="Vínculo com a PUC" className="grid gap-2">
              {ROLES.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  role="radio"
                  aria-checked={role === r.value}
                  onClick={() => chooseRole(r.value)}
                  className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                    role === r.value ? "border-blue bg-blue-mist" : "border-rule hover:border-stone-light"
                  }`}
                >
                  <span>
                    <span className="block text-[.98rem] font-semibold">{r.label}</span>
                    <span className="mt-0.5 block text-[.8rem] text-stone">{r.hint}</span>
                  </span>
                  {role === r.value && <Check size={18} className="shrink-0 text-blue-deep" />}
                </button>
              ))}
            </div>
          )}

          {step === "name" && (
            <LabelInput label="Seu nome" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" />
          )}

          {step === "course" && (
            <>
              <ComboField
                label="Curso"
                value={course}
                onChange={(v) => {
                  setCourse(v);
                  setError("");
                }}
                options={COURSES.map((c) => ({ value: c, label: c }))}
                allowCustom
                maxLength={120}
              />
              {role === "aluno" && (
                <ComboField
                  label="Período"
                  value={period}
                  onChange={(v) => {
                    setPeriod(v);
                    setError("");
                  }}
                  options={PERIOD_OPTIONS}
                  className="mt-4"
                />
              )}
            </>
          )}

          {step === "departments" &&
            (allDepts.length === 0 ? (
              <p className="text-[.88rem] text-stone">{hydrated ? "Nenhum departamento cadastrado ainda." : "Carregando departamentos…"}</p>
            ) : (
              <div className="grid gap-3">
                {depts.map((d, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <ComboField
                      label={depts.length > 1 ? `Departamento ${i + 1}` : "Departamento"}
                      value={d}
                      onChange={(v) => setDeptAt(i, v)}
                      // cada departamento só pode ser escolhido uma vez
                      options={allDepts.filter((x) => x === d || !depts.includes(x)).map((x) => ({ value: x, label: x }))}
                      className="min-w-0 flex-1"
                    />
                    {(depts.length > 1 || d) && (
                      <button
                        type="button"
                        onClick={() => removeDeptAt(i)}
                        aria-label={d ? `Remover ${d}` : "Remover departamento"}
                        className="flex size-10 shrink-0 items-center justify-center rounded-xl text-stone hover:bg-chip hover:text-ink"
                      >
                        <X size={18} />
                      </button>
                    )}
                  </div>
                ))}
                {canAddDept && (
                  <button
                    type="button"
                    onClick={() => setDepts([...depts, ""])}
                    className="flex h-12 items-center justify-center gap-2 rounded-xl border border-dashed border-rule text-[.9rem] font-medium text-stone transition-colors hover:border-stone-light hover:text-ink"
                  >
                    <Plus size={17} /> Adicionar mais um departamento
                  </button>
                )}
              </div>
            ))}

          {step === "subjects" && (
            <>
              <p className="-mt-3 mb-3 text-[.84rem] text-stone">
                {role === "aluno"
                  ? curriculum === null
                    ? "Carregando o currículo do seu curso…"
                    : periodOf.size
                      ? `Marcamos as do seu período no currículo. Ajuste como quiser${codes.length ? ` · ${codes.length} escolhidas` : ""}.`
                      : `Ainda não temos o currículo do seu curso: procure suas disciplinas${codes.length ? ` · ${codes.length} escolhidas` : ""}.`
                  : `Opcional${codes.length ? ` · ${codes.length} escolhidas` : ""}. Você pode pular esta etapa.`}
              </p>
              <div className="rounded-xl border border-rule">
                <input
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filtrar por código ou nome…"
                  aria-label="Filtrar disciplinas"
                  className="w-full border-b border-rule bg-transparent px-3 py-2.5 text-[.88rem] outline-none"
                />
                <ul className="max-h-64 overflow-y-auto p-1.5">
                  {shownSubjects.map((s, i) => (
                    <li key={s.code}>
                      {/* Aluno sem filtro: título de cada período do currículo */}
                      {role === "aluno" && !q && periodOf.size > 0 && periodOf.get(s.code) !== periodOf.get(shownSubjects[i - 1]?.code ?? "") && (
                        <p className={`px-2 pb-1 text-[.74rem] font-semibold uppercase tracking-[.04em] text-stone ${i === 0 ? "pt-1" : "pt-3"}`}>
                          {periodOf.get(s.code) ? `${periodOf.get(s.code)}º período` : "Sem período fixo"}
                          {String(periodOf.get(s.code)) === period && " · o seu"}
                        </p>
                      )}
                      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-chip">
                        <input type="checkbox" checked={codes.includes(s.code)} onChange={() => toggleCode(s.code)} className="size-4 accent-[var(--color-blue)]" />
                        <span className="shrink-0 font-mono text-[.76rem] text-stone">{s.code}</span>
                        <span className="text-[.88rem]">{s.name}</span>
                      </label>
                    </li>
                  ))}
                  {shownSubjects.length === 0 && <li className="px-2 py-2 text-[.85rem] text-stone">Nenhuma disciplina encontrada.</li>}
                </ul>
              </div>
            </>
          )}

          {step === "access" && (
            <>
              <LabelInput label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required className="mb-4" />
              <LabelInput
                label="Senha"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={6}
                required
                className="mb-1.5"
              />
              <p className="text-[.76rem] text-stone">Pelo menos 6 caracteres.</p>
            </>
          )}

          {error && (
            <p role="alert" className="mt-4 text-[.85rem] text-red-deep">
              {error}
            </p>
          )}

          <div className="mt-6 flex items-center gap-2">
            {index > 0 && (
              <button type="button" onClick={() => goTo(index - 1)} className="btn btn-ghost">
                <ArrowLeft size={15} /> Voltar
              </button>
            )}
            <button type="submit" disabled={sending} className="btn btn-primary ml-auto min-w-[140px] justify-center">
              {last ? (sending ? "Aguarde…" : "Criar conta") : "Continuar"}
            </button>
          </div>
        </div>
      </form>

      <p className="mt-5 text-center text-[.88rem] text-stone">
        Já tem conta?{" "}
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-medium text-blue-deep underline">
          Entrar
        </Link>
      </p>
    </div>
  );
}
