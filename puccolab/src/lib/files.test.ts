import { describe, expect, it } from "vitest";
import { fileType } from "@/lib/files";

describe("fileType", () => {
  it("dá o tipo aceito pelo bucket a partir da extensão, sem depender do navegador", () => {
    expect(fileType("Lista 3.ZIP")).toBe("application/zip");
    expect(fileType("resumo.final.pdf")).toBe("application/pdf");
    expect(fileType("slides.pptx")).toContain("presentationml");
  });

  it("recusa extensões fora da lista", () => {
    expect(fileType("virus.exe")).toBeUndefined();
    expect(fileType("sem-extensao")).toBeUndefined();
  });
});
