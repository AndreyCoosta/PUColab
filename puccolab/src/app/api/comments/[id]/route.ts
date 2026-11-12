import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/supabase/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Apaga um comentário. Pode: o próprio autor, ou um admin (moderação). Quando é a moderação,
 * o autor do comentário recebe um aviso. Corpo opcional: { "reason": "..." }.
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Comentário não encontrado." }, { status: 404 });

  const { supabase, userId, isAdmin } = await getSession();
  if (!userId) return NextResponse.json({ error: "Entre na sua conta para continuar." }, { status: 401 });

  const db = createAdminClient();
  const { data: comment } = await db
    .from("comments")
    .select("author_id, body, items(title, is_test)")
    .eq("id", id)
    .maybeSingle<{ author_id: string; body: string; items: { title: string; is_test: boolean } | null }>();
  if (!comment) return NextResponse.json({ error: "Comentário não encontrado." }, { status: 404 });
  const isAuthor = comment.author_id === userId;
  if (!isAuthor && !isAdmin) {
    return NextResponse.json({ error: "Só quem escreveu pode apagar este comentário." }, { status: 403 });
  }

  // Autor apaga com a própria sessão (o RLS confere de novo); a moderação, com a chave secreta.
  const { data: deleted, error } = await (isAuthor ? supabase : db).from("comments").delete().eq("id", id).select("id");
  if (error || !deleted?.length) {
    return NextResponse.json({ error: "Não foi possível apagar o comentário." }, { status: 500 });
  }

  if (!isAuthor) {
    let reason = "";
    try {
      const body = (await request.json()) as { reason?: unknown };
      if (typeof body.reason === "string") reason = body.reason.trim().slice(0, 500);
    } catch {
      // sem corpo: sem motivo
    }
    await db.from("moderation_log").insert({
      admin_id: userId,
      action: "delete",
      target_type: "comment",
      comment_id: id,
      target_title: comment.items?.title ?? null,
      target_user_id: comment.author_id,
      note: reason || null,
    });
    const excerpt = comment.body.length > 120 ? comment.body.slice(0, 119) + "…" : comment.body;
    await db.from("notifications").insert({
      user_id: comment.author_id,
      type: "moderation",
      title: "Seu comentário foi removido pela moderação",
      body: `Em “${comment.items?.title ?? "uma publicação"}”: “${excerpt}”${reason ? ` — Motivo: ${reason}` : ""}`.slice(0, 1000),
      actor_id: userId,
      is_test: comment.items?.is_test ?? false,
    });
  }
  return NextResponse.json({ ok: true });
}
