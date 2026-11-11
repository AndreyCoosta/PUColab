-- 0005: disciplinas do Bacharelado em Ciência da Computação (CCP/BCC), currículo 2023.
-- Fonte: PUC-Rio, "Currículo do curso", Perfil-2023-0 (emitido em 30/01/2025).
-- Entram as 38 disciplinas do currículo; os grupos de optativas e eletivas
-- (INF0400, ELO0900, ACP0900 etc.) não são disciplinas e ficam de fora.
-- Pode rodar mais de uma vez: disciplina que já existe recebe o nome oficial e o
-- departamento; nenhuma é apagada.

insert into public.subjects (code, name, dept) values
  -- 1º período
  ('CRE1200', 'O Humano e o Fenômeno Religioso', 'Formação Humanística'),
  ('CTC4002', 'Modelagem e Programação', 'Centro Técnico Científico'),
  ('INF1009', 'Lógica para Computação', 'Informática'),
  ('INF1012', 'Modelagem de Dados', 'Informática'),
  ('INF1034', 'Práticas de Programação', 'Informática'),
  ('LET1920', 'Compreensão e Produção de Texto Técnico', 'Letras'),
  -- 2º período
  ('INF1037', 'Programação em C', 'Informática'),
  ('INF1039', 'Projetos: Aplicações Interativas', 'Informática'),
  ('INF1403', 'Introdução à Interação Humano-Computador', 'Informática'),
  ('MAT4161', 'Cálculo a Uma Variável', 'Matemática'),
  ('MAT4200', 'Álgebra Linear I', 'Matemática'),
  -- 3º período
  ('INF1010', 'Estruturas de Dados Avançadas', 'Informática'),
  ('INF1018', 'Software Básico', 'Informática'),
  ('INF1040', 'Projeto de Programação Modular', 'Informática'),
  ('INF1383', 'Bancos de Dados', 'Informática'),
  ('MAT4162', 'Cálculo a Várias Variáveis I', 'Matemática'),
  -- 4º período
  ('INF1027', 'Teste e Medição de Software', 'Informática'),
  ('INF1032', 'Introdução à Ciência dos Dados', 'Informática'),
  ('INF1041', 'Engenharia de Software', 'Informática'),
  ('INF1316', 'Sistemas Operacionais', 'Informática'),
  ('INF1636', 'Programação Orientada a Objetos', 'Informática'),
  ('MAT1320', 'Introdução à Matemática Discreta', 'Matemática'),
  ('MAT4202', 'Álgebra Linear II', 'Matemática'),
  -- 5º período
  ('CRE1241', 'Ética Cristã', 'Formação Humanística'),
  ('INF1022', 'Analisadores Léxicos e Sintáticos', 'Informática'),
  ('INF1029', 'Introdução à Arquitetura de Computadores', 'Informática'),
  ('INF1631', 'Estruturas Discretas', 'Informática'),
  ('INF1643', 'Redes de Comunicação de Dados', 'Informática'),
  ('INF1771', 'Inteligência Artificial', 'Informática'),
  -- 6º período
  ('CRE1275', 'Ética Socioambiental e Direitos Humanos', 'Formação Humanística'),
  ('INF1014', 'Seminários', 'Informática'),
  ('INF1045', 'Projeto e Construção de Sistemas', 'Informática'),
  ('INF1416', 'Segurança da Informação', 'Informática'),
  ('INF1721', 'Análise de Algoritmos', 'Informática'),
  ('INF1920', 'Estágio Supervisionado', 'Informática'),
  -- 7º período
  ('INF1015', 'Computabilidade', 'Informática'),
  ('INF1950', 'Projeto Final I', 'Informática'),
  -- 8º período
  ('INF1951', 'Projeto Final II', 'Informática')
on conflict (code) do update
  set name = excluded.name,
      dept = excluded.dept;
