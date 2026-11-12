import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/supabase/session";
import { MATERIALS_BUCKET } from "@/lib/files";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Apaga um material ou fórum. Pode: o próprio autor, ou um admin (moderação).
 * Comentários, votos e salvos do item somem junto (on delete cascade). O arquivo do material
 * é removido do bucket com a chave secreta, porque o autor não pode apagar arquivos (0007).
 * Quando é a moderação que apaga, o autor recebe um aviso (com o motivo, se houver).
 * Corpo opcional: { "reason": "..." }.
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Publicação não encontrada." }, { status: 404 });

  const { supabase, userId, isAdmin } = await getSession();
  if (!userId) return NextResponse.json({ error: "Entre na sua conta para continuar." }, { status: 401 });

  const db = createAdminClient();
  const { data: item } = await db.from("items").select("author_id, title, file_path, is_test").eq("id", id).maybeSingle();
  if (!item) return NextResponse.json({ error: "Publicação não encontrada." }, { status: 404 });
  const isAuthor = item.author_id === userId;
  if (!isAuthor && !isAdmin) {
    return NextResponse.json({ error: "Só quem publicou pode apagar esta publicação." }, { status: 403 });
  }

  // Autor apaga com a própria sessão (o RLS confere de novo); a moderação, com a chave secreta.
  const { data: deleted, error } = await (isAuthor ? supabase : db).from("items").delete().eq("id", id).select("id");
  if (error || !deleted?.length) {
    return NextResponse.json({ error: "Não foi possível apagar a publicação." }, { status: 500 });
  }

  if (item.file_path) {
    const { error: fileError } = await db.storage.from(MATERIALS_BUCKET).remove([item.file_path]);
    // A publicação já sumiu; um arquivo que sobrar no bucket não é acessível (o download exige o item).
    if (fileError) console.error(`[items] arquivo de ${id} não foi removido:`, fileError.message);
  }

  if (!isAuthor) {
    const reason = await readReason(request);
    await db.from("moderation_log").insert({
      admin_id: userId,
      action: "delete",
      target_type: "item",
      item_id: id,
      target_title: item.title,
      target_user_id: item.author_id,
      note: reason || null,
    });
    await db.from("notifications").insert({
      user_id: item.author_id,
      type: "moderation",
      title: "Sua publicação foi removida pela moderação",
      body: `“${item.title}”${reason ? ` — Motivo: ${reason}` : ""}`.slice(0, 1000),
      actor_id: userId,
      is_test: item.is_test,
    });
  }
  return NextResponse.json({ ok: true });
}

async function readReason(request: Request) {
  try {
    const body = (await request.json()) as { reason?: unknown };
    return typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  } catch {
    return "";
  }
}
