/**
 * Sugestões de cursos de graduação para o cadastro. O campo aceita texto livre: a lista só
 * ajuda a digitar, então um curso que falte aqui não impede ninguém de se cadastrar.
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
  "Filosofia",
  "Física",
  "Geografia",
  "História",
  "Letras",
  "Matemática",
  "Nutrição",
  "Pedagogia",
  "Psicologia",
  "Química",
  "Relações Internacionais",
  "Serviço Social",
  "Sistemas de Informação",
  "Teologia",
];

/** Vínculo com a PUC escolhido no cadastro (mesmos valores da coluna profiles.role). */
export type Role = "aluno" | "ex_aluno" | "professor";

export const ROLES: { value: Role; label: string; hint: string }[] = [
  { value: "aluno", label: "Aluno", hint: "Estou cursando a graduação" },
  { value: "ex_aluno", label: "Ex-aluno", hint: "Já me formei ou saí do curso" },
  { value: "professor", label: "Professor", hint: "Dou aula na PUC" },
];

export const PERIODS = Array.from({ length: 12 }, (_, i) => i + 1);
