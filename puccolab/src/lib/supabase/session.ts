import { createClient } from "@/lib/supabase/server";

/**
 * Quem está fazendo a requisição (rotas do servidor). `isAdmin` vem da função is_admin()
 * do banco, que só responde sobre o próprio usuário logado.
 */
export async function getSession() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims.sub ?? null;
  if (!userId) return { supabase, userId: null, isAdmin: false } as const;
  const { data } = await supabase.rpc("is_admin");
  return { supabase, userId, isAdmin: data === true } as const;
}
