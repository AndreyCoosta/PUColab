"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { authMessage } from "@/lib/auth";
import { useStore } from "@/store/useStore";
import LabelInput from "@/components/LabelInput";
import SocialLogin from "@/components/SocialLogin";
import { useUI } from "@/store/useUI";

/** Página de login. A criação de conta fica em /cadastro (SignupForm). */
const LINK_ERRORS: Record<string, string> = {
  link: "Link de confirmação inválido ou expirado.",
  social: "Não foi possível entrar com essa conta. Tente de novo.",
};

export default function LoginForm({ linkError, next }: { linkError?: string; next: string }) {
  const router = useRouter();
  const user = useStore((s) => s.user);
  const showToast = useUI((s) => s.showToast);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState((linkError && LINK_ERRORS[linkError]) || "");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, router, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setError("");
    setSending(true);
    const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
    setSending(false);
    if (error) return setError(authMessage(error.message));
    showToast("Bem-vindo de volta!");
    // o redirecionamento acontece quando o Providers carregar o usuário
  }

  return (
    <div className="mx-auto max-w-[400px] rounded-[14px] border border-rule bg-surface px-[22px] pb-6 pt-[22px]">
      <h1 className="mb-5 text-[1.4rem] font-semibold">Entrar</h1>

      <form onSubmit={submit} noValidate>
        <LabelInput label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required className="mb-4" />
        <LabelInput
          label="Senha"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
          className="mb-4"
        />

        {error && (
          <p role="alert" className="mb-2 text-[.82rem] text-red-deep">
            {error}
          </p>
        )}

        <button type="submit" disabled={sending} className="btn btn-primary mt-1.5 w-full justify-center">
          {sending ? "Aguarde…" : "Entrar"}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3 text-[.8rem] text-stone" aria-hidden>
        <span className="h-px flex-1 bg-rule" />
        ou
        <span className="h-px flex-1 bg-rule" />
      </div>

      <SocialLogin next={next} onError={setError} />

      <p className="mt-4 text-center text-[.88rem] text-stone">
        Ainda não tem conta?{" "}
        <Link href={`/cadastro?next=${encodeURIComponent(next)}`} className="font-medium text-blue-deep underline">
          Criar conta
        </Link>
      </p>
    </div>
  );
}
