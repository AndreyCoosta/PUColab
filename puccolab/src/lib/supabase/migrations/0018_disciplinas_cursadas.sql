-- 0018: "Matérias já cursadas", organizadas pelo período em que a pessoa cursou.
-- Rode depois da 0017.
--
-- completed_subjects: as disciplinas que o usuário já cursou, com o período (1º a 12º) ou null
--   quando ele não informou. Fica separada de user_subjects ("Minhas disciplinas" = cursando agora):
--   marcar uma disciplina como cursada a tira de "Minhas disciplinas".
-- No cadastro, o aluno já recebe como cursadas as disciplinas do currículo do curso dos períodos
--   anteriores ao dele (cada uma no período do currículo). Os alunos que já existem recebem o mesmo
--   aqui no fim. Dá para mudar tudo depois na página "Já cursadas".

create table public.completed_subjects (
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  subject_code text not null references public.subjects(code) on delete cascade,
  period smallint check (period between 1 and 12),
  created_at timestamptz not null default now(),
  primary key (user_id, subject_code)
);
create index completed_subjects_subject_code_idx on public.completed_subjects (subject_code);

alter table public.completed_subjects enable row level security;
create policy "minhas cursadas" on public.completed_subjects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.completed_subjects from anon, authenticated;
grant select, insert, delete on public.completed_subjects to authenticated;
grant update (period) on public.completed_subjects to authenticated;

-- No máximo 100 cursadas por usuário (um curso inteiro com folga para optativas).
create function public.completed_subjects_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.completed_subjects where user_id = new.user_id) >= 100 then
    raise exception 'limite de disciplinas cursadas atingido' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger completed_subjects_limit before insert on public.completed_subjects
  for each row execute function public.completed_subjects_limit();
revoke execute on function public.completed_subjects_limit() from public, anon, authenticated;

-- Cursada não é mais "cursando": sai de "Minhas disciplinas".
create function public.completed_subjects_leave_current() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.user_subjects where user_id = new.user_id and subject_code = new.subject_code;
  return new;
end $$;
create trigger completed_subjects_leave_current after insert on public.completed_subjects
  for each row execute function public.completed_subjects_leave_current();
revoke execute on function public.completed_subjects_leave_current() from public, anon, authenticated;

-- ========== Cadastro ==========
-- Igual à 0012, mais as cursadas do aluno (currículo dos períodos anteriores ao dele).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role text := nullif(trim(meta ->> 'role'), '');
  v_course text := case when v_role in ('aluno', 'ex_aluno') then nullif(trim(meta ->> 'course'), '') end;
  v_period smallint := case when v_role = 'aluno' and (meta ->> 'period') ~ '^[0-9]{1,2}$' then (meta ->> 'period')::smallint end;
begin
  insert into public.profiles (id, display_name, role, course, period, departments)
  values (
    new.id,
    left(coalesce(
      nullif(trim(meta ->> 'display_name'), ''),
      nullif(split_part(new.email, '@', 1), ''),
      'Usuário'
    ), 40),
    v_role,
    v_course,
    v_period,
    case when v_role = 'professor' and jsonb_typeof(meta -> 'departments') = 'array'
      then array(select distinct trim(d) from jsonb_array_elements_text(meta -> 'departments') d where trim(d) <> '') end
  )
  on conflict (id) do nothing;

  if jsonb_typeof(meta -> 'subject_codes') = 'array' then
    insert into public.user_subjects (user_id, subject_code)
    select new.id, s.code
      from public.subjects s
     where s.code in (select upper(trim(c)) from jsonb_array_elements_text(meta -> 'subject_codes') c)
     limit 60
    on conflict do nothing;
  elsif v_role = 'aluno' then
    insert into public.user_subjects (user_id, subject_code)
    select new.id, cs.subject_code
      from public.course_subjects cs
     where lower(cs.course) = lower(v_course) and cs.period = v_period
    on conflict do nothing;
  end if;

  -- Cursadas: o currículo antes do período atual, menos o que a pessoa marcou como cursando agora.
  if v_role = 'aluno' and v_period > 1 then
    insert into public.completed_subjects (user_id, subject_code, period)
    select new.id, cs.subject_code, cs.period
      from public.course_subjects cs
     where lower(cs.course) = lower(v_course) and cs.period < v_period
       and not exists (select 1 from public.user_subjects us where us.user_id = new.id and us.subject_code = cs.subject_code)
     limit 100
    on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ========== Alunos que já existem ==========
-- Mesma regra do cadastro. Desliga o trigger de "sair de Minhas disciplinas" para não mexer no que
-- a pessoa já escolheu: o que ela marcou como cursando fica de fora.
alter table public.completed_subjects disable trigger completed_subjects_leave_current;
insert into public.completed_subjects (user_id, subject_code, period)
select p.id, cs.subject_code, cs.period
  from public.profiles p
  join public.course_subjects cs on lower(cs.course) = lower(p.course) and cs.period < p.period
 where p.role = 'aluno'
   and not exists (select 1 from public.user_subjects us where us.user_id = p.id and us.subject_code = cs.subject_code)
on conflict do nothing;
alter table public.completed_subjects enable trigger completed_subjects_leave_current;
