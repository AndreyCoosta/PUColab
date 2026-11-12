import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Apaga um comentário. Por enquanto só o próprio autor pode (política "apagar comment" do
 * banco); quando existirem admins, a checagem de permissão entra aqui, como em /api/items/[id].
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Comentário não encontrado." }, { status: 404 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims.sub;
  if (!userId) return NextResponse.json({ error: "Entre na sua conta para continuar." }, { status: 401 });

  const { data: comment } = await supabase.from("comments").select("author_id").eq("id", id).maybeSingle();
  if (!comment) return NextResponse.json({ error: "Comentário não encontrado." }, { status: 404 });
  if (comment.author_id !== userId) {
    return NextResponse.json({ error: "Só quem escreveu pode apagar este comentário." }, { status: 403 });
  }

  // Apaga com a sessão do usuário: o RLS confere de novo que ele é o autor.
  const { data: deleted, error } = await supabase.from("comments").delete().eq("id", id).select("id");
  if (error || !deleted?.length) {
    return NextResponse.json({ error: "Não foi possível apagar o comentário." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
