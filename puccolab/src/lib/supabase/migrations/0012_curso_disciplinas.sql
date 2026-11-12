-- 0012: liga curso e período às disciplinas e guarda as disciplinas de cada usuário.
-- Rode depois da 0011 (notificações, da branch comentário).
--
-- course_subjects: o currículo de cada curso (em que período cada disciplina é recomendada).
--   Por enquanto só Ciência da Computação, com os períodos do currículo 2023 (o mesmo da 0005).
--   O nome do curso é o mesmo da lista do cadastro (src/lib/courses.ts) e de profiles.course.
-- user_subjects: as disciplinas do usuário ("Minhas disciplinas"). No cadastro, o aluno já
--   recebe as do seu período; depois cada um adiciona ou tira pela página da matéria.
--   Substitui profiles.subject_codes da 0009 (só o professor tinha): os dados são copiados.

-- ========== Currículo dos cursos ==========
create table public.course_subjects (
  course text not null check (char_length(course) between 2 and 120),
  subject_code text not null references public.subjects(code) on delete cascade,
  period smallint check (period between 1 and 12),   -- null: optativa, sem período fixo
  primary key (course, subject_code)
);
create index course_subjects_subject_code_idx on public.course_subjects (subject_code);

alter table public.course_subjects enable row level security;
create policy "ler curriculo" on public.course_subjects for select using (true);
-- Só leitura para o site; o currículo muda por migração.
revoke all on public.course_subjects from anon, authenticated;
grant select on public.course_subjects to anon, authenticated;

insert into public.course_subjects (course, subject_code, period) values
  ('Ciência da Computação', 'CRE1200', 1),
  ('Ciência da Computação', 'CTC4002', 1),
  ('Ciência da Computação', 'INF1009', 1),
  ('Ciência da Computação', 'INF1012', 1),
  ('Ciência da Computação', 'INF1034', 1),
  ('Ciência da Computação', 'LET1920', 1),
  ('Ciência da Computação', 'INF1037', 2),
  ('Ciência da Computação', 'INF1039', 2),
  ('Ciência da Computação', 'INF1403', 2),
  ('Ciência da Computação', 'MAT4161', 2),
  ('Ciência da Computação', 'MAT4200', 2),
  ('Ciência da Computação', 'INF1010', 3),
  ('Ciência da Computação', 'INF1018', 3),
  ('Ciência da Computação', 'INF1040', 3),
  ('Ciência da Computação', 'INF1383', 3),
  ('Ciência da Computação', 'MAT4162', 3),
  ('Ciência da Computação', 'INF1027', 4),
  ('Ciência da Computação', 'INF1032', 4),
  ('Ciência da Computação', 'INF1041', 4),
  ('Ciência da Computação', 'INF1316', 4),
  ('Ciência da Computação', 'INF1636', 4),
  ('Ciência da Computação', 'MAT1320', 4),
  ('Ciência da Computação', 'MAT4202', 4),
  ('Ciência da Computação', 'CRE1241', 5),
  ('Ciência da Computação', 'INF1022', 5),
  ('Ciência da Computação', 'INF1029', 5),
  ('Ciência da Computação', 'INF1631', 5),
  ('Ciência da Computação', 'INF1643', 5),
  ('Ciência da Computação', 'INF1771', 5),
  ('Ciência da Computação', 'CRE1275', 6),
  ('Ciência da Computação', 'INF1014', 6),
  ('Ciência da Computação', 'INF1045', 6),
  ('Ciência da Computação', 'INF1416', 6),
  ('Ciência da Computação', 'INF1721', 6),
  ('Ciência da Computação', 'INF1920', 6),
  ('Ciência da Computação', 'INF1015', 7),
  ('Ciência da Computação', 'INF1950', 7),
  ('Ciência da Computação', 'INF1951', 8)
on conflict (course, subject_code) do update set period = excluded.period;

-- ========== Disciplinas de cada usuário ==========
create table public.user_subjects (
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  subject_code text not null references public.subjects(code) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, subject_code)
);
create index user_subjects_subject_code_idx on public.user_subjects (subject_code);

alter table public.user_subjects enable row level security;
create policy "minhas disciplinas" on public.user_subjects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.user_subjects from anon, authenticated;
grant select, insert, delete on public.user_subjects to authenticated;

-- Cada usuário com no máximo 60 disciplinas.
create function public.user_subjects_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.user_subjects where user_id = new.user_id) >= 60 then
    raise exception 'limite de disciplinas atingido' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger user_subjects_limit before insert on public.user_subjects
  for each row execute function public.user_subjects_limit();
revoke execute on function public.user_subjects_limit() from public, anon, authenticated;

-- ========== profiles.subject_codes vira user_subjects ==========
insert into public.user_subjects (user_id, subject_code)
select p.id, c
  from public.profiles p, unnest(p.subject_codes) c
 where exists (select 1 from public.subjects s where s.code = c)
on conflict do nothing;

alter table public.profiles drop constraint profiles_role_fields;
alter table public.profiles drop column subject_codes;
alter table public.profiles add constraint profiles_role_fields check (
  role is null
  or (role = 'aluno' and course is not null and period is not null and departments is null)
  or (role = 'ex_aluno' and course is not null and period is null and departments is null)
  or (role = 'professor' and course is null and period is null
      and coalesce(cardinality(departments), 0) between 1 and 10)
);

-- ========== Cadastro ==========
-- O nome é cortado em 40 caracteres, o limite de profiles.display_name (0002): sem isso, um
-- e-mail longo sem nome derrubava o cadastro inteiro.
-- As disciplinas escolhidas no cadastro (metadado subject_codes) vão para user_subjects.
-- Aluno que não mandou a lista recebe as do currículo do seu curso naquele período.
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
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- O usuário pode corrigir curso, período e departamentos depois (o tipo de vínculo, não).
grant update (course, period, departments) on public.profiles to authenticated;
