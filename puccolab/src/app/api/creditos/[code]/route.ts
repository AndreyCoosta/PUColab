import { NextResponse } from "next/server";

const CODE = /^[A-Z]{3}\d{4}$/;

/**
 * Créditos de uma disciplina da PUC-Rio, lidos da ementa oficial. O fluxograma usa para as
 * disciplinas de fora do currículo do curso (as do currículo já têm os créditos no banco).
 * Responde { credits: número } ou { credits: null } quando a ementa não existe ou não respondeu.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  if (!CODE.test(code)) return NextResponse.json({ credits: null }, { status: 400 });
  try {
    const res = await fetch(`https://www.puc-rio.br/ferramentas/ementas/ementa.aspx?cd=${code}`, {
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 60 * 60 * 24 * 30 }, // os créditos de uma disciplina não mudam: um mês de cache
    });
    if (!res.ok) return NextResponse.json({ credits: null });
    // A página vem em ISO-8859-1; "N créditos" aparece logo depois do nome, antes da ementa.
    const html = new TextDecoder("latin1").decode(await res.arrayBuffer());
    const head = html.slice(0, html.search(/>\s*Ementa\s*</) > 0 ? html.search(/>\s*Ementa\s*</) : 6000);
    const found = /(\d{1,2})\s*cr[ée]ditos?/i.exec(head.replace(/<[^>]+>/g, " "));
    const credits = found ? Number(found[1]) : null;
    return NextResponse.json({ credits: credits != null && credits <= 60 ? credits : null });
  } catch {
    return NextResponse.json({ credits: null });
  }
}
