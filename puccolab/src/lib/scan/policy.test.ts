import { describe, expect, it } from "vitest";
import { decide, inspect, zipEntries } from "@/lib/scan/policy";
import { extension, fileRejection } from "@/lib/files";

const enc = (s: string) => new TextEncoder().encode(s);

/** Monta um ZIP mínimo (arquivos vazios, sem compressão) só com o que o inspetor lê. */
function makeZip(entries: { name: string; encrypted?: boolean; size?: number }[]) {
  const locals: number[] = [];
  const central: number[] = [];
  const u16 = (a: number[], v: number) => a.push(v & 0xff, (v >> 8) & 0xff);
  const u32 = (a: number[], v: number) => a.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff);
  for (const e of entries) {
    const name = [...enc(e.name)];
    const flags = (e.encrypted ? 1 : 0) | 0x800;
    const offset = locals.length;
    u32(locals, 0x04034b50); u16(locals, 20); u16(locals, flags); u16(locals, 0); u16(locals, 0); u16(locals, 0);
    u32(locals, 0); u32(locals, 0); u32(locals, 0); u16(locals, name.length); u16(locals, 0);
    locals.push(...name);
    u32(central, 0x02014b50); u16(central, 20); u16(central, 20); u16(central, flags); u16(central, 0);
    u16(central, 0); u16(central, 0); u32(central, 0); u32(central, 0); u32(central, e.size ?? 0);
    u16(central, name.length); u16(central, 0); u16(central, 0); u16(central, 0); u16(central, 0);
    u32(central, 0); u32(central, offset);
    central.push(...name);
  }
  const end: number[] = [];
  u32(end, 0x06054b50); u16(end, 0); u16(end, 0); u16(end, entries.length); u16(end, entries.length);
  u32(end, central.length); u32(end, locals.length); u16(end, 0);
  return new Uint8Array([...locals, ...central, ...end]);
}

const docx = (extra: string[] = []) => makeZip([{ name: "[Content_Types].xml" }, { name: "word/document.xml" }, ...extra.map((name) => ({ name }))]);

describe("extensões", () => {
  it("ignora pontos e espaços no fim, como o Windows", () => {
    expect(extension("trabalho.EXE. ")).toBe("exe");
    expect(extension("resumo.final.pdf")).toBe("pdf");
    expect(extension(".gitignore")).toBe("");
  });

  it("proíbe executáveis com mensagem própria", () => {
    expect(fileRejection("setup.exe")).toMatch(/executáveis/);
    expect(fileRejection("lista.rar")).toMatch(/executáveis/);
    expect(fileRejection("planilha.xlsx")).toMatch(/não aceito/);
    expect(fileRejection("prova.pdf")).toBeNull();
  });
});

describe("inspeção do conteúdo", () => {
  it("aceita arquivos com o conteúdo que a extensão promete", () => {
    expect(inspect(enc("%PDF-1.7\n..."), "prova.pdf")).toBeNull();
    expect(inspect(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]), "foto.png")).toBeNull();
    expect(inspect(enc("anotações da aula"), "notas.txt")).toBeNull();
    expect(inspect(docx(), "resumo.docx")).toBeNull();
    expect(inspect(makeZip([{ name: "lista/q1.c" }, { name: "lista/" }]), "lista.zip")).toBeNull();
  });

  it("barra executável disfarçado, qualquer que seja a extensão", () => {
    expect(inspect(new Uint8Array([0x4d, 0x5a, 0x90, 0]), "resumo.pdf")).toMatch(/executável/);
    expect(inspect(new Uint8Array([0x7f, 0x45, 0x4c, 0x46]), "notas.txt")).toMatch(/executável/);
  });

  it("barra conteúdo que não bate com a extensão", () => {
    expect(inspect(enc("<html>"), "prova.pdf")).toMatch(/não corresponde/);
    expect(inspect(new Uint8Array([0x61, 0, 0x62]), "notas.txt")).toMatch(/não corresponde/);
    expect(inspect(new Uint8Array(), "vazio.pdf")).toMatch(/vazio/);
  });

  it("barra ZIP com executável, script, outro ZIP ou senha", () => {
    expect(inspect(makeZip([{ name: "trabalho/Setup.EXE" }]), "t.zip")).toMatch(/Setup\.EXE/);
    expect(inspect(makeZip([{ name: "fatura.pdf.lnk" }]), "t.zip")).toMatch(/não permitido/);
    expect(inspect(makeZip([{ name: "dentro.zip" }]), "t.zip")).toMatch(/ZIP dentro de ZIP/);
    expect(inspect(makeZip([{ name: "a.txt", encrypted: true }]), "t.zip")).toMatch(/senha/);
    expect(inspect(makeZip([{ name: "a.txt", size: 0x7fffffff }, { name: "b.txt", size: 0x7fffffff }]), "t.zip")).toMatch(/grande demais/);
  });

  it("barra documento com macro ou que não é Office de verdade", () => {
    expect(inspect(docx(["word/vbaProject.bin"]), "r.docx")).toMatch(/macros/);
    expect(inspect(docx(["word/activeX/activeX1.bin"]), "r.docx")).toMatch(/ActiveX/);
    expect(inspect(makeZip([{ name: "a.txt" }]), "r.docx")).toMatch(/não é um \.docx/);
    // .bin comum do Office (configuração de impressora) continua permitido
    expect(inspect(docx(["word/printerSettings/printerSettings1.bin"]), "r.docx")).toBeNull();
  });

  it("lê a lista de um ZIP e recusa ZIP corrompido", () => {
    expect(zipEntries(makeZip([{ name: "a.txt" }, { name: "b/c.md" }]))?.map((e) => e.name)).toEqual(["a.txt", "b/c.md"]);
    expect(zipEntries(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).toBeNull();
  });
});

describe("decisão pelos antivírus", () => {
  const stats = (malicious: number, suspicious = 0) => ({ malicious, suspicious, undetected: 60, harmless: 0 });

  it("ZIP (risco alto): 1 acusação já bloqueia", () => {
    expect(decide("a.zip", stats(1)).status).toBe("blocked");
    expect(decide("a.zip", stats(0, 2)).status).toBe("blocked");
    expect(decide("a.zip", stats(0, 1)).status).toBe("clean");
  });

  it("PDF/DOCX/PPTX (risco médio): bloqueia a partir de 2", () => {
    expect(decide("a.pdf", stats(1)).status).toBe("clean");
    expect(decide("a.docx", stats(2)).reason).toBe("2 antivírus identificaram o arquivo como malicioso.");
  });

  it("imagem e TXT (risco baixo): tolera alarmes isolados", () => {
    expect(decide("a.png", stats(2, 5)).status).toBe("clean");
    expect(decide("a.txt", stats(3)).status).toBe("blocked");
  });

  it("veredito malicioso de sandbox bloqueia em qualquer tipo", () => {
    expect(decide("a.png", stats(0), true).status).toBe("blocked");
  });
});
