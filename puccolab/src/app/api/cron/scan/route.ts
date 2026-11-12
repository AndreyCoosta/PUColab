import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { processQueue } from "@/lib/scan/process";

export const maxDuration = 60;

/**
 * Processa a fila de materiais pendentes (por exemplo, de quem publicou e fechou a página
 * antes do resultado). Deve ser chamada a cada minuto ou dois por um agendador, com o
 * cabeçalho "Authorization: Bearer <CRON_SECRET>". Veja o README.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  }
  return NextResponse.json({ processed: await processQueue() });
}
