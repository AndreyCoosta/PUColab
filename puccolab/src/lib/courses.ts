/**
 * Cursos de graduação aceitos no cadastro. Digitar filtra a lista, mas só vale um curso dela;
 * curso novo entra aqui.
 */
export const COURSES = [
  "Administração",
  "Arquitetura e Urbanismo",
  "Artes Cênicas",
  "Ciência da Computação",
  "Ciências Biológicas",
  "Ciências Econômicas",
  "Ciências Sociais",
  "Cinema",
  "Comunicação Social",
  "Design",
  "Direito",
  "Engenharia Ambiental",
  "Engenharia Civil",
  "Engenharia de Computação",
  "Engenharia de Controle e Automação",
  "Engenharia de Materiais",
  "Engenharia de Petróleo",
  "Engenharia de Produção",
  "Engenharia Elétrica",
  "Engenharia Mecânica",
  "Engenharia Química",
  "Farmácia",
  "Filosofia",
  "Física",
  "Geografia",
  "História",
  "Inteligência Artificial",
  "Jornalismo",
  "Letras",
  "Matemática",
  "Matemática Aplicada e Computacional",
  "Neurociências",
  "Nutrição",
  "Pedagogia",
  "Psicologia",
  "Química",
  "Relações Internacionais",
  "Serviço Social",
  "Sistemas de Informação",
  "Sustentabilidade",
  "Teologia",
];

/** Vínculo com a PUC escolhido no cadastro (mesmos valores da coluna profiles.role). */
export type Role = "aluno" | "ex_aluno" | "professor";

export const ROLES: { value: Role; label: string; hint: string }[] = [
  { value: "aluno", label: "Aluno", hint: "Estou cursando a graduação" },
  { value: "ex_aluno", label: "Ex-aluno", hint: "Já me formei ou saí do curso" },
  { value: "professor", label: "Professor", hint: "Dou aula na PUC" },
];

/** Períodos do aluno: do 1º ao 11º, e "12º+" para quem está do 12º em diante (valor 12). */
export const PERIOD_OPTIONS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: i + 1 === 12 ? "12º+ período" : `${i + 1}º período`,
}));
