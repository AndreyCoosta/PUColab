import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/utils";

/** Destino do link de confirmação de e-mail e da volta do login com Google/Apple (OAuth). */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const supabase = await createClient();

  // Fluxo padrão (PKCE): o link do e-mail volta com ?code=...
  // Template de e-mail customizado: volta com ?token_hash=...&type=...
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error("link sem código") };

  // OAuth cancelado ou recusado no provedor volta com ?error=...; o login com e-mail, com link ruim.
  const social = searchParams.has("error");
  const target = error ? `/login?erro=${social ? "social" : "link"}` : safeNext(searchParams.get("next"));
  return NextResponse.redirect(new URL(target, request.url));
}
