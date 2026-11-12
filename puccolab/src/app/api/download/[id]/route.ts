import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/supabase/session";
import { MATERIALS_BUCKET } from "@/lib/files";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Download de um material. O bucket é privado: aqui o servidor confere que o arquivo
 * passou na verificação, conta o download e redireciona para um link que vale 60 s.
 * Material de teste ou suspenso só pode ser baixado por admins (e o de teste não conta download).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const unavailable = () => NextResponse.redirect(new URL(`/material/${UUID.test(id) ? id : ""}`, request.url));
  if (!UUID.test(id)) return unavailable();

  const db = createAdminClient();
  const { data: item } = await db
    .from("items")
    .select("file_path, file_name, is_test, suspended_at")
    .eq("id", id)
    .eq("kind", "material")
    .eq("scan_status", "clean")
    .maybeSingle();
  if (!item?.file_path) return unavailable();
  if (item.is_test || item.suspended_at) {
    const { isAdmin } = await getSession();
    if (!isAdmin) return unavailable();
  }

  const { data, error } = await db.storage
    .from(MATERIALS_BUCKET)
    .createSignedUrl(item.file_path, 60, { download: item.file_name ?? true });
  if (error || !data) return unavailable();

  await db.rpc("increment_downloads", { item: id });
  return NextResponse.redirect(data.signedUrl);
}
