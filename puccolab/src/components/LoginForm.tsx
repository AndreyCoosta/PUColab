"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/store/useStore";
import { useUI } from "@/store/useUI";

type Mode = "login" | "signup";

/** Traduz as mensagens mais comuns do Supabase Auth. */
function authMessage(msg: string) {
  if (/invalid login credentials/i.test(msg)) return "E-mail ou senha incorretos.";
  if (/email not confirmed/i.test(msg)) return "Confirme seu e-mail antes de entrar (veja sua caixa de entrada).";
  if (/already registered/i.test(msg)) return "Já existe uma conta com esse e-mail.";
  if (/password/i.test(msg)) return "A senha precisa ter pelo menos 6 caracteres.";
  if (/rate limit/i.test(msg)) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
  return msg;
}

export default function LoginForm({ linkError, next }: { linkError: boolean; next: string }) {
  const router = useRouter();
  const user = useStore((s) => s.user);
  const showToast = useUI((s) => s.showToast);
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(linkError ? "Link de confirmação inválido ou expirado." : "");
  const [info, setInfo] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, router, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setError("");
    setInfo("");
    if (mode === "signup" && !name.trim()) return setError("Informe como quer aparecer.");

    setSending(true);
    const auth = createClient().auth;
    if (mode === "login") {
      const { error } = await auth.signInWithPassword({ email: email.trim(), password });
      setSending(false);
      if (error) return setError(authMessage(error.message));
      showToast("Bem-vindo de volta!");
      return; // o redirecionamento acontece quando o Providers carregar o usuário
    }

    const { data, error } = await auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: name.trim().slice(0, 40) },
        emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`,
      },
    });
    setSending(false);
    if (error) return setError(authMessage(error.message));
    if (data.session) {
      showToast("Conta criada!");
    } else {
      setInfo("Conta criada! Enviamos um link de confirmação para o seu e-mail.");
    }
  }

  const label = "mb-[13px] flex flex-col gap-1.5 text-[.82rem] font-medium text-stone";
  const tab = (m: Mode) =>
    `flex-1 rounded-[7px] px-[13px] py-[7px] text-[.85rem] font-medium ${mode === m ? "bg-blue-mist text-blue-deep" : "text-stone"}`;

  return (
    <div className="mx-auto max-w-[400px] rounded-[14px] border border-rule bg-surface px-[22px] pb-6 pt-[22px]">
      <h1 className="mb-4 text-[1.3rem] font-semibold">{mode === "login" ? "Entrar" : "Criar conta"}</h1>

      <div className="mb-4 flex gap-1 rounded-[9px] border border-rule p-[3px]" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => setMode("login")} className={tab("login")}>
          Entrar
        </button>
        <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => setMode("signup")} className={tab("signup")}>
          Criar conta
        </button>
      </div>

      <form onSubmit={submit} noValidate>
        {mode === "signup" && (
          <label className={label}>
            Seu nome
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Como quer aparecer" className="field" />
          </label>
        )}
        <label className={label}>
          E-mail
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required className="field" />
        </label>
        <label className={label}>
          Senha
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={6}
            required
            className="field"
          />
        </label>

        {error && <p className="mb-2 text-[.82rem] text-red-deep">{error}</p>}
        {info && <p className="mb-2 text-[.82rem] text-green-deep">{info}</p>}

        <button type="submit" disabled={sending} className="btn btn-primary mt-1.5 w-full justify-center">
          {sending ? "Aguarde…" : mode === "login" ? "Entrar" : "Criar conta"}
        </button>
      </form>
    </div>
  );
}
