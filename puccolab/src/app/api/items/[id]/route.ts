import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MATERIALS_BUCKET } from "@/lib/files";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Apaga um material ou fórum. Por enquanto só o próprio autor pode (política "apagar item"
 * do banco); quando existirem admins, a checagem de permissão entra aqui.
 * Comentários, votos e salvos do item somem junto (on delete cascade). O arquivo do material
 * é removido do bucket com a chave secreta, porque o autor não pode apagar arquivos (0007).
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Publicação não encontrada." }, { status: 404 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims.sub;
  if (!userId) return NextResponse.json({ error: "Entre na sua conta para continuar." }, { status: 401 });

  const { data: item } = await supabase.from("items").select("author_id, file_path").eq("id", id).maybeSingle();
  if (!item) return NextResponse.json({ error: "Publicação não encontrada." }, { status: 404 });
  if (item.author_id !== userId) {
    return NextResponse.json({ error: "Só quem publicou pode apagar esta publicação." }, { status: 403 });
  }

  // Apaga com a sessão do usuário: o RLS confere de novo que ele é o autor.
  const { data: deleted, error } = await supabase.from("items").delete().eq("id", id).select("id");
  if (error || !deleted?.length) {
    return NextResponse.json({ error: "Não foi possível apagar a publicação." }, { status: 500 });
  }

  if (item.file_path) {
    const { error: fileError } = await createAdminClient().storage.from(MATERIALS_BUCKET).remove([item.file_path]);
    // A publicação já sumiu; um arquivo que sobrar no bucket não é acessível (o download exige o item).
    if (fileError) console.error(`[items] arquivo de ${id} não foi removido:`, fileError.message);
  }
  return NextResponse.json({ ok: true });
}
