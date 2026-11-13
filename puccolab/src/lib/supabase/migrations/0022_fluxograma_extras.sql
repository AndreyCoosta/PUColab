-- 0022: disciplinas de fora do currículo no plano do aluno. Rode depois da 0021.
--
-- O aluno pode acrescentar ao fluxograma disciplinas que não são do currículo do curso dele
-- (de outro curso, eletivas já escolhidas, intercâmbio...). Ficam em course_plans.extras:
--   { "FIS1053": { "code": "FIS1053", "name": "Física 1", "credits": 4, "period": 4 } }
-- A chave é o código da disciplina (ou "+nome" quando ela não tem código); period é o
-- período em que o aluno a colocou. Não têm pré-requisitos: o site não conhece o currículo delas.

alter table public.course_plans
  add column extras jsonb not null default '{}'::jsonb,
  add constraint course_plans_extras check (jsonb_typeof(extras) = 'object' and octet_length(extras::text) <= 8192);

grant insert (extras) on public.course_plans to authenticated;
grant update (extras) on public.course_plans to authenticated;
