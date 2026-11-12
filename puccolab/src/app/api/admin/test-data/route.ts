import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/supabase/session";
import { MATERIALS_BUCKET } from "@/lib/files";

/**
 * Área de testes: apaga todas as publicações de teste (com comentários, votos, denúncias
 * ligadas e arquivos no bucket) e todas as notificações de teste. Só admins.
 */
export async function DELETE() {
  const { userId, isAdmin } = await getSession();
  if (!userId) return NextResponse.json({ error: "Entre na sua conta para continuar." }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Apenas admins." }, { status: 403 });

  const db = createAdminClient();
  const { data: items, error } = await db.from("items").select("id, file_path").eq("is_test", true);
  if (error) return NextResponse.json({ error: "Não foi possível listar os dados de teste." }, { status: 500 });

  const ids = (items ?? []).map((i) => i.id);
  const files = (items ?? []).map((i) => i.file_path).filter((p): p is string => !!p);
  if (ids.length) {
    // Denúncias de conteúdo de teste também são de teste: saem antes (elas não somem em cascata).
    await db.from("reports").delete().in("item_id", ids);
    const del = await db.from("items").delete().in("id", ids);
    if (del.error) return NextResponse.json({ error: "Não foi possível apagar as publicações de teste." }, { status: 500 });
  }
  if (files.length) {
    const { error: fileError } = await db.storage.from(MATERIALS_BUCKET).remove(files);
    if (fileError) console.error("[test-data] arquivos não removidos:", fileError.message);
  }
  const { count } = await db.from("notifications").delete({ count: "exact" }).eq("is_test", true);
  return NextResponse.json({ items: ids.length, notifications: count ?? 0 });
}
