-- 0018: fluxograma do curso e o plano de períodos de cada aluno. Rode depois da 0017.
--
-- O que entra:
--   course_subjects.credits / min_credits → créditos da disciplina e créditos cursados exigidos
--   course_groups        → blocos de optativas e eletivas da periodização (não são disciplinas)
--   course_prerequisites → pré-requisitos e co-requisitos dentro do currículo
--   course_curricula     → (view) quais cursos têm currículo
--   course_plans         → o plano de cada aluno: período atual, até onde projetar, o que já
--                          cursou e em que período quer cada disciplina
--
-- Fontes (Ciência da Computação, currículo 2023):
--   - PUC-Rio, "Currículo do curso", Perfil-2023-0 (emitido em 30/01/2025): créditos e pré-requisitos.
--   - PUC-Rio, Coordenação Central de Graduação, "Periodização - Ciência da Computação
--     (Currículo 2023)": em que período ficam as optativas e eletivas.
--   - Ementas das disciplinas (puc-rio.br/ferramentas/ementas): co-requisitos.
--
-- Como os pré-requisitos foram lidos: a PUC lista alternativas ("INF1007 ou INF1037"), quase
-- sempre a mesma disciplina em currículos diferentes. Aqui fica só a alternativa formada por
-- disciplinas DESTE currículo; havendo mais de uma, a que exige menos. Não entram:
-- nivelamento de Matemática e de Português, e equivalências de outros currículos.

-- ========== Créditos ==========
alter table public.course_subjects
  add column credits smallint check (credits between 1 and 60),
  -- Total de créditos já cursados que a disciplina exige (ex.: estágio e projeto final).
  add column min_credits smallint check (min_credits between 1 and 400);

update public.course_subjects cs
   set credits = v.credits, min_credits = v.min_credits
  from (values
    ('CRE1200', 4, null), ('CTC4002', 6, null), ('INF1009', 4, null), ('INF1012', 2, null),
    ('INF1034', 4, null), ('LET1920', 2, null),
    ('INF1037', 4, null), ('INF1039', 4, null), ('INF1403', 4, null), ('MAT4161', 6, null),
    ('MAT4200', 4, null),
    ('INF1010', 4, null), ('INF1018', 4, null), ('INF1040', 4, null), ('INF1383', 4, null),
    ('MAT4162', 4, null),
    ('INF1027', 4, null), ('INF1032', 4, null), ('INF1041', 4, null), ('INF1316', 4, null),
    ('INF1636', 4, null), ('MAT1320', 4, null), ('MAT4202', 4, null),
    ('CRE1241', 2, null), ('INF1022', 4, null), ('INF1029', 4, null), ('INF1631', 4, null),
    ('INF1643', 4, null), ('INF1771', 4, null),
    ('CRE1275', 2, 100), ('INF1014', 1, null), ('INF1045', 6, null), ('INF1416', 4, null),
    ('INF1721', 4, null), ('INF1920', 1, 118),
    ('INF1015', 4, null), ('INF1950', 2, 120),
    ('INF1951', 2, null)
  ) as v(code, credits, min_credits)
 where cs.course = 'Ciência da Computação' and cs.subject_code = v.code;

-- ========== Blocos de optativas e eletivas ==========
-- Uma linha por bloco da periodização: "4 créditos de eletivas de orientação no 6º período".
-- O mesmo grupo pode aparecer em mais de um período. period null: sem período fixo.
create table public.course_groups (
  course text not null check (char_length(course) between 2 and 120),
  code text not null check (code ~ '^[A-Z]{3}[0-9]{4}$'),
  name text not null check (char_length(name) between 3 and 120),
  period smallint check (period between 1 and 12),
  credits smallint not null check (credits between 1 and 60),
  unique nulls not distinct (course, code, period)
);

alter table public.course_groups enable row level security;
create policy "ler grupos do curriculo" on public.course_groups for select using (true);
-- Só leitura para o site; o currículo muda por migração.
revoke all on public.course_groups from anon, authenticated;
grant select on public.course_groups to anon, authenticated;

insert into public.course_groups (course, code, name, period, credits) values
  ('Ciência da Computação', 'CRE0712', 'Optativas de Cristianismo', 3, 4),
  ('Ciência da Computação', 'ELL0900', 'Eletivas Livres', 3, 4),
  ('Ciência da Computação', 'INF0377', 'Optativas de Probabilidade e Estatística', 5, 4),
  ('Ciência da Computação', 'INF0400', 'Optativas de Ciência da Computação I', 6, 4),
  ('Ciência da Computação', 'ELO0900', 'Eletivas de Orientação', 6, 4),
  ('Ciência da Computação', 'INF0308', 'Optativas de Programação Avançada', 7, 4),
  ('Ciência da Computação', 'INF0401', 'Optativas de Ciência da Computação II', 7, 4),
  ('Ciência da Computação', 'ELO0900', 'Eletivas de Orientação', 7, 8),
  ('Ciência da Computação', 'EXT0100', 'Optativas de Extensão', 7, 4),
  ('Ciência da Computação', 'JUR0205', 'Optativas de Direito para o CTC', 7, 2),
  ('Ciência da Computação', 'FIL0300', 'Optativas de Filosofia', 8, 4),
  ('Ciência da Computação', 'ELO0900', 'Eletivas de Orientação', 8, 4),
  ('Ciência da Computação', 'ELL0900', 'Eletivas Livres', 8, 4),
  ('Ciência da Computação', 'EXT0100', 'Optativas de Extensão', 8, 8),
  ('Ciência da Computação', 'ACP0900', 'Atividades Complementares', null, 10);

-- ========== Pré-requisitos ==========
-- subject_code exige requires_code. Os dois são códigos do currículo do curso: uma disciplina
-- (course_subjects) ou um grupo (course_groups; vale para todos os blocos dele).
--   pre: precisa ter cursado ANTES.
--   co:  co-requisito, pode ser cursado antes ou NO MESMO período.
create table public.course_prerequisites (
  course text not null check (char_length(course) between 2 and 120),
  subject_code text not null check (subject_code ~ '^[A-Z]{3}[0-9]{4}$'),
  requires_code text not null check (requires_code ~ '^[A-Z]{3}[0-9]{4}$'),
  kind text not null default 'pre' check (kind in ('pre', 'co')),
  primary key (course, subject_code, requires_code),
  check (subject_code <> requires_code)
);
create index course_prerequisites_requires_idx on public.course_prerequisites (course, requires_code);

alter table public.course_prerequisites enable row level security;
create policy "ler pre-requisitos" on public.course_prerequisites for select using (true);
revoke all on public.course_prerequisites from anon, authenticated;
grant select on public.course_prerequisites to anon, authenticated;

insert into public.course_prerequisites (course, subject_code, requires_code, kind) values
  -- 2º período
  ('Ciência da Computação', 'INF1037', 'CTC4002', 'pre'),
  ('Ciência da Computação', 'INF1039', 'CTC4002', 'pre'),
  ('Ciência da Computação', 'INF1039', 'INF1037', 'co'),
  ('Ciência da Computação', 'INF1039', 'INF1403', 'co'),
  ('Ciência da Computação', 'MAT4161', 'CTC4002', 'pre'),
  ('Ciência da Computação', 'MAT4200', 'CTC4002', 'pre'),
  -- 3º período
  ('Ciência da Computação', 'CRE0712', 'CRE1200', 'pre'),
  ('Ciência da Computação', 'INF1010', 'INF1037', 'pre'),
  ('Ciência da Computação', 'INF1018', 'INF1037', 'pre'),
  ('Ciência da Computação', 'INF1040', 'INF1037', 'pre'),
  ('Ciência da Computação', 'INF1040', 'INF1010', 'co'),
  ('Ciência da Computação', 'INF1040', 'INF1018', 'co'),
  ('Ciência da Computação', 'INF1383', 'INF1012', 'pre'),
  ('Ciência da Computação', 'INF1383', 'INF1037', 'pre'),
  ('Ciência da Computação', 'MAT4162', 'MAT4161', 'pre'),
  -- 4º período
  ('Ciência da Computação', 'INF1027', 'INF1040', 'pre'),
  ('Ciência da Computação', 'INF1032', 'INF1037', 'pre'),
  ('Ciência da Computação', 'INF1032', 'MAT4200', 'pre'),
  ('Ciência da Computação', 'INF1041', 'INF1010', 'pre'),
  ('Ciência da Computação', 'INF1041', 'INF1040', 'pre'),
  ('Ciência da Computação', 'INF1041', 'INF1383', 'pre'),
  ('Ciência da Computação', 'INF1041', 'INF1027', 'co'),
  ('Ciência da Computação', 'INF1041', 'INF1636', 'co'),
  ('Ciência da Computação', 'INF1316', 'INF1018', 'pre'),
  ('Ciência da Computação', 'INF1636', 'INF1040', 'pre'),
  ('Ciência da Computação', 'MAT4202', 'MAT4200', 'pre'),
  -- 5º período
  ('Ciência da Computação', 'CRE1241', 'CRE0712', 'pre'),
  ('Ciência da Computação', 'INF1022', 'INF1009', 'pre'),
  ('Ciência da Computação', 'INF1022', 'INF1037', 'pre'),
  ('Ciência da Computação', 'INF1029', 'INF1018', 'pre'),
  ('Ciência da Computação', 'INF1631', 'INF1037', 'pre'),
  ('Ciência da Computação', 'INF1631', 'MAT1320', 'pre'),
  ('Ciência da Computação', 'INF1643', 'INF1316', 'pre'),
  ('Ciência da Computação', 'INF1771', 'INF1009', 'pre'),
  ('Ciência da Computação', 'INF1771', 'INF1010', 'pre'),
  -- 6º período (CRE1275 exige também 100 créditos; INF1920, 118: ver min_credits)
  ('Ciência da Computação', 'CRE1275', 'CRE1241', 'pre'),
  ('Ciência da Computação', 'INF1045', 'INF1027', 'pre'),
  ('Ciência da Computação', 'INF1045', 'INF1383', 'pre'),
  ('Ciência da Computação', 'INF1045', 'INF1636', 'pre'),
  ('Ciência da Computação', 'INF1416', 'INF1383', 'pre'),
  ('Ciência da Computação', 'INF1416', 'INF1643', 'pre'),
  ('Ciência da Computação', 'INF1721', 'INF1037', 'pre'),
  ('Ciência da Computação', 'INF1721', 'INF1631', 'pre'),
  -- 7º período (INF1950 exige 120 créditos: ver min_credits)
  ('Ciência da Computação', 'INF1015', 'INF1022', 'pre'),
  ('Ciência da Computação', 'INF1015', 'INF1721', 'pre'),
  -- 8º período
  ('Ciência da Computação', 'INF1951', 'INF1950', 'pre');

-- Confere os dados acima: todo código precisa existir no currículo do mesmo curso, e a
-- periodização oficial precisa respeitar os próprios pré-requisitos (o que também garante
-- que não há ciclo). Se alguma linha estiver errada, a migração inteira falha.
do $$
declare
  bad text;
begin
  with nodes as (
    select course, subject_code as code, period from public.course_subjects
    union
    select course, code, period from public.course_groups
  ), checked as (
    select p.course, p.subject_code, p.requires_code, p.kind,
           (select min(n.period) from nodes n where n.course = p.course and n.code = p.subject_code) as s_period,
           (select max(n.period) from nodes n where n.course = p.course and n.code = p.requires_code) as r_period,
           exists (select 1 from nodes n where n.course = p.course and n.code = p.subject_code) as s_ok,
           exists (select 1 from nodes n where n.course = p.course and n.code = p.requires_code) as r_ok
      from public.course_prerequisites p
  )
  select string_agg(subject_code || ' <- ' || requires_code, ', ') into bad
    from checked
   where not s_ok or not r_ok
      or (kind = 'pre' and r_period >= s_period)
      or (kind = 'co' and r_period > s_period);
  if bad is not null then
    raise exception 'course_prerequisites com erro: %', bad;
  end if;

  select string_agg(subject_code, ', ') into bad
    from public.course_subjects
   where course = 'Ciência da Computação' and credits is null;
  if bad is not null then
    raise exception 'disciplinas sem créditos: %', bad;
  end if;
end $$;

-- ========== Cursos com currículo ==========
-- Uma linha por curso que já tem currículo, com o número de períodos. O site usa para saber
-- de quais cursos existe fluxograma. security_invoker: vale a permissão de quem consulta.
create view public.course_curricula with (security_invoker = true) as
  select course, max(period) as periods
    from public.course_subjects
   group by course;
revoke all on public.course_curricula from anon, authenticated;
grant select on public.course_curricula to anon, authenticated;

-- ========== Plano de cada aluno ==========
-- Um plano por usuário e curso. O site calcula o fluxograma a partir do currículo e disto:
--   current_period → período em que o aluno está
--   until_period   → até que período ele quer projetar
--   max_credits    → carga máxima por período (null: sem limite)
--   done           → { "INF1010": true, "MAT4161": false }: exceções ao padrão, que é
--                    "cursada se o período recomendado já passou"
--   pins           → { "INF1316": 6 }: período escolhido à mão para a disciplina
-- As chaves são o código da disciplina ou "CÓDIGO@período" para um bloco de optativas.
create table public.course_plans (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  course text not null check (char_length(course) between 2 and 120),
  current_period smallint not null check (current_period between 1 and 12),
  until_period smallint not null check (until_period between 1 and 20),
  max_credits smallint check (max_credits between 1 and 60),
  done jsonb not null default '{}'::jsonb,
  pins jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, course),
  constraint course_plans_until check (until_period >= current_period),
  constraint course_plans_maps check (jsonb_typeof(done) = 'object' and jsonb_typeof(pins) = 'object'),
  -- Um currículo tem dezenas de disciplinas: 8 KB sobram, e ninguém guarda outra coisa aqui.
  constraint course_plans_size check (octet_length(done::text) <= 8192 and octet_length(pins::text) <= 8192)
);

alter table public.course_plans enable row level security;
create policy "meu plano" on public.course_plans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.course_plans from anon, authenticated;
grant select, delete on public.course_plans to authenticated;
grant insert (user_id, course, current_period, until_period, max_credits, done, pins, updated_at)
  on public.course_plans to authenticated;
-- user_id e course entram no update porque o upsert reescreve a linha inteira; o RLS garante
-- que é o plano do próprio usuário.
grant update (user_id, course, current_period, until_period, max_credits, done, pins, updated_at)
  on public.course_plans to authenticated;
