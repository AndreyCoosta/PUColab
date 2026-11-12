import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente com a chave secreta (sb_secret_...): ignora o RLS. Só para rotas do servidor
 * (src/app/api/), nunca em componentes "use client". Sem o prefixo NEXT_PUBLIC_, a chave
 * nem é incluída no código do navegador.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY não está configurada");
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
