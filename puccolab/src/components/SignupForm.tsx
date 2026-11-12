"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAllSubjects, useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";
import { authMessage } from "@/lib/auth";
import { COURSES, PERIODS, ROLES, type Role } from "@/lib/courses";
import LabelInput from "@/components/LabelInput";

const MAX_DEPTS = 10;
const MAX_SUBJECTS = 40;

/** Página de criação de conta: o tipo de vínculo (aluno, ex-aluno, professor) decide os campos. */
export default function SignupForm({ next }: { next: string }) {
  const router = useRouter();
  const user = useStore((s) => s.user);
  const subjects = useAllSubjects();
  const showToast = useUI((s) => s.showToast);

  const [role, setRole] = useState<Role>("aluno");
  const [name, setName] = useState("");
  const [course, setCourse] = useState("");
  const [period, setPeriod] = useState("");
  const [depts, setDepts] = useState<string[]>([]);
  const [codes, setCodes] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, router, next]);

  // Departamentos que têm disciplinas cadastradas, e as disciplinas dos escolhidos.
  const allDepts = useMemo(() => [...new Set(subjects.map((s) => s.dept))].sort((a, b) => a.localeCompare(b)), [subjects]);
  const deptSubjects = subjects.filter((s) => depts.includes(s.dept));
  const q = filter.trim().toLowerCase();
  const shownSubjects = q
    ? deptSubjects.filter((s) => s.code.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
    : deptSubjects;

  function toggleDept(d: string) {
    if (depts.includes(d)) {
      setDepts(depts.filter((x) => x !== d));
      // Tira as disciplinas do departamento desmarcado.
      setCodes(codes.filter((c) => subjects.find((s) => s.code === c)?.dept !== d));
    } else if (depts.length < MAX_DEPTS) {
      setDepts([...depts, d]);
    }
  }

  function toggleCode(c: string) {
    setCodes(codes.includes(c) ? codes.filter((x) => x !== c) : codes.length < MAX_SUBJECTS ? [...codes, c] : codes);
  }

  function validate(): string | null {
    if (!name.trim()) return "Informe seu nome.";
    if (role !== "professor" && course.trim().length < 2) return "Informe o seu curso.";
    if (role === "aluno" && !period) return "Escolha o período em que você está.";
    if (role === "professor" && depts.length === 0) return "Escolha pelo menos um departamento.";
    if (!email.trim()) return "Informe o seu e-mail.";
    if (password.length < 6) return "A senha precisa ter pelo menos 6 caracteres.";
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setError("");
    setInfo("");
    const problem = validate();
    if (problem) return setError(problem);

    // Os dados do vínculo vão nos metadados; o trigger do banco grava no perfil (migração 0008).
    const data: Record<string, unknown> = { display_name: name.trim().slice(0, 40), role };
    if (role !== "professor") data.course = course.trim().slice(0, 120);
    if (role === "aluno") data.period = period;
    if (role === "professor") {
      data.departments = depts;
      data.subject_codes = codes;
    }

    setSending(true);
    const { data: res, error } = await createClient().auth.signUp({
      email: email.trim(),
      password,
      options: { data, emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}` },
    });
    setSending(false);
    if (error) return setError(authMessage(error.message));
    if (res.session) showToast("Conta criada!");
    else setInfo("Conta criada! Enviamos um link de confirmação para o seu e-mail.");
  }

  const section = "mb-5";
  const sectionTitle = "mb-2.5 text-[.82rem] font-semibold text-stone";
  const chip = (on: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[.85rem] font-medium transition-colors ${
      on ? "bg-blue text-white" : "bg-chip text-ink hover:brightness-110"
    }`;

  return (
    <div className="mx-auto max-w-[520px] rounded-[14px] border border-rule bg-surface px-[22px] pb-6 pt-[22px]">
      <h1 className="mb-1 text-[1.4rem] font-semibold">Criar conta</h1>
      <p className="mb-5 text-[.88rem] text-stone">
        Já tem conta?{" "}
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-medium text-blue-deep underline">
          Entrar
        </Link>
      </p>

      {/* Qualquer mudança apaga o erro anterior (campos de texto pelo onInput, botões pelo onClick). */}
      <form onSubmit={submit} onInput={() => setError("")} onClickCapture={(e) => (e.target as HTMLElement).closest("button[type=button], input[type=checkbox]") && setError("")} noValidate>
        <fieldset className={section}>
          <legend className={sectionTitle}>Qual o seu vínculo com a PUC?</legend>
          <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
            {ROLES.map((r) => (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={role === r.value}
                onClick={() => setRole(r.value)}
                className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  role === r.value ? "border-blue bg-blue-mist" : "border-rule hover:border-stone-light"
                }`}
              >
                <span className="block text-[.95rem] font-semibold">{r.label}</span>
                <span className="mt-0.5 block text-[.76rem] text-stone">{r.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <LabelInput label="Seu nome" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" className="mb-4" />

        {role !== "professor" && (
          <>
            <LabelInput
              label="Curso"
              type="text"
              list="cursos"
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              maxLength={120}
              className="mb-4"
            />
            <datalist id="cursos">
              {COURSES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </>
        )}

        {role === "aluno" && (
          <div className={section}>
            <p className={sectionTitle} id="periodo-titulo">
              Período
            </p>
            <div role="radiogroup" aria-labelledby="periodo-titulo" className="flex flex-wrap gap-1.5">
              {PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={period === String(p)}
                  aria-label={`${p}º período`}
                  onClick={() => setPeriod(String(p))}
                  className={`size-10 rounded-full text-[.9rem] font-semibold tabular-nums transition-colors ${
                    period === String(p) ? "bg-blue text-white" : "bg-chip text-ink hover:brightness-110"
                  }`}
                >
                  {p}º
                </button>
              ))}
            </div>
          </div>
        )}

        {role === "professor" && (
          <>
            <div className={section}>
              <p className={sectionTitle}>Departamentos</p>
              <div className="flex flex-wrap gap-1.5">
                {allDepts.map((d) => (
                  <button key={d} type="button" aria-pressed={depts.includes(d)} onClick={() => toggleDept(d)} className={chip(depts.includes(d))}>
                    {depts.includes(d) && <Check size={14} />}
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className={section}>
              <p className={sectionTitle}>
                Disciplinas que você leciona <span className="font-normal">(opcional{codes.length ? ` · ${codes.length} escolhidas` : ""})</span>
              </p>
              {depts.length === 0 ? (
                <p className="rounded-xl border border-dashed border-rule px-3 py-3 text-[.85rem] text-stone">
                  Escolha um departamento para ver as disciplinas dele.
                </p>
              ) : (
                <div className="rounded-xl border border-rule">
                  <input
                    type="search"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Filtrar por código ou nome…"
                    aria-label="Filtrar disciplinas"
                    className="w-full border-b border-rule bg-transparent px-3 py-2.5 text-[.88rem] outline-none"
                  />
                  <ul className="max-h-60 overflow-y-auto p-1.5">
                    {shownSubjects.map((s) => {
                      const on = codes.includes(s.code);
                      return (
                        <li key={s.code}>
                          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-chip">
                            <input type="checkbox" checked={on} onChange={() => toggleCode(s.code)} className="size-4 accent-[var(--color-blue)]" />
                            <span className="shrink-0 font-mono text-[.76rem] text-stone">{s.code}</span>
                            <span className="text-[.88rem]">{s.name}</span>
                          </label>
                        </li>
                      );
                    })}
                    {shownSubjects.length === 0 && <li className="px-2 py-2 text-[.85rem] text-stone">Nenhuma disciplina encontrada.</li>}
                  </ul>
                </div>
              )}
            </div>
          </>
        )}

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
        <p className="mb-4 text-[.76rem] text-stone">Pelo menos 6 caracteres.</p>

        {error && (
          <p role="alert" className="mb-2 text-[.85rem] text-red-deep">
            {error}
          </p>
        )}
        {info && (
          <p role="status" className="mb-2 text-[.85rem] text-green-deep">
            {info}
          </p>
        )}

        <button type="submit" disabled={sending} className="btn btn-primary mt-1.5 w-full justify-center">
          {sending ? "Aguarde…" : "Criar conta"}
        </button>
      </form>
    </div>
  );
}
