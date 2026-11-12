/**
 * Motivos de denúncia (mesmos valores da coluna reports.reason, migração 0013).
 * Baseados nos mais comuns em redes sociais, mais os acadêmicos (fraude e plágio).
 * A ordem aqui é a ordem em que aparecem na janela de denúncia.
 */
export const REPORT_REASONS = [
  { value: "spam", label: "Spam ou propaganda", hint: "Conteúdo repetido, divulgação ou links enganosos" },
  { value: "assedio", label: "Assédio ou bullying", hint: "Ataques, humilhação ou perseguição a alguém" },
  { value: "odio", label: "Discurso de ódio", hint: "Ataques por raça, religião, gênero, orientação sexual, deficiência…" },
  { value: "violencia", label: "Violência ou ameaça", hint: "Ameaças, incitação à violência ou conteúdo violento" },
  { value: "sexual", label: "Conteúdo sexual ou impróprio", hint: "Nudez, conteúdo sexual ou chocante" },
  { value: "autolesao", label: "Suicídio ou automutilação", hint: "Alguém pode estar em risco" },
  { value: "desinformacao", label: "Informação falsa", hint: "Conteúdo enganoso ou errado de propósito" },
  { value: "direitos_autorais", label: "Plágio ou direitos autorais", hint: "Material de outra pessoa publicado sem autorização" },
  { value: "fraude_academica", label: "Fraude acadêmica", hint: "Respostas de prova em andamento, cola ou venda de trabalhos" },
  { value: "dados_pessoais", label: "Exposição de dados pessoais", hint: "Telefone, endereço, documentos ou fotos de alguém sem permissão" },
  { value: "outro", label: "Outro motivo", hint: "Conte nos detalhes o que aconteceu" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];
export type ReportTarget = { type: "item"; id: string } | { type: "comment"; id: string };

export const REPORT_DETAILS_MAX = 1000;
/** "Outro motivo" exige detalhes com pelo menos isso de texto (mesma regra do banco). */
export const REPORT_OTHER_MIN = 5;

export function reasonLabel(value: string) {
  return REPORT_REASONS.find((r) => r.value === value)?.label ?? "Outro motivo";
}

/** Erro de validação para mostrar no formulário, ou null se pode enviar. */
export function reportProblem(reason: ReportReason | null, details: string): string | null {
  if (!reason) return "Escolha o motivo da denúncia.";
  if (details.length > REPORT_DETAILS_MAX) return `Os detalhes podem ter no máximo ${REPORT_DETAILS_MAX} caracteres.`;
  if (reason === "outro" && details.trim().length < REPORT_OTHER_MIN) return "Em “Outro motivo”, conte nos detalhes o que aconteceu.";
  return null;
}
