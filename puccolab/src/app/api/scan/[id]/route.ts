import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { processScan } from "@/lib/scan/process";

// Pode baixar até 20 MB do bucket e reenviar ao VirusTotal.
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Avança a verificação de um material e devolve { status, reason }.
 * Chamada pelo navegador do autor logo depois de publicar e, enquanto estiver
 * "pending", de tempos em tempos pela página do material.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims.sub;
  if (!userId) return NextResponse.json({ error: "não autenticado" }, { status: 401 });

  // Só o autor dispara a verificação do próprio material.
  const { data: item } = await supabase
    .from("items")
    .select("author_id")
    .eq("id", id)
    .eq("kind", "material")
    .maybeSingle();
  if (!item || item.author_id !== userId) return NextResponse.json({ error: "não encontrado" }, { status: 404 });

  const state = await processScan(id);
  if (!state) return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  return NextResponse.json(state);
}
