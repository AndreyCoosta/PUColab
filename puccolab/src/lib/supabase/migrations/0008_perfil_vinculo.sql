-- 0008: vínculo do usuário com a PUC, preenchido na página de cadastro. Rode depois da 0007.
--
-- Aluno: curso e período. Ex-aluno: curso. Professor: departamentos e disciplinas.
-- O cadastro manda esses dados nos metadados do Supabase Auth, e o trigger handle_new_user
-- grava no perfil. Ninguém confere ainda se quem marca "professor" é professor: por enquanto
-- o vínculo é só informativo e não dá permissão nenhuma.

alter table public.profiles
  add column role text,                -- 'aluno' | 'ex_aluno' | 'professor'
  add column course text,              -- aluno e ex-aluno
  add column period smallint,          -- só aluno
  add column departments text[],       -- só professor
  add column subject_codes text[];     -- só professor (códigos de public.subjects)

-- Perfis antigos ficam sem vínculo (null); os novos precisam dos campos do tipo escolhido.
alter table public.profiles
  add constraint profiles_role check (role is null or role in ('aluno', 'ex_aluno', 'professor')),
  add constraint profiles_course_len check (course is null or char_length(course) between 2 and 120),
  add constraint profiles_period check (period is null or period between 1 and 12),
  add constraint profiles_role_fields check (
    role is null
    or (role = 'aluno' and course is not null and period is not null and departments is null and subject_codes is null)
    or (role = 'ex_aluno' and course is not null and period is null and departments is null and subject_codes is null)
    or (role = 'professor' and course is null and period is null
        and coalesce(cardinality(departments), 0) between 1 and 10
        and coalesce(cardinality(subject_codes), 0) <= 40)
  );

-- Cadastro: lê o vínculo dos metadados. Dado inválido vira null e a regra acima recusa o
-- cadastro com erro, em vez de gravar um perfil pela metade.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role text := nullif(trim(meta ->> 'role'), '');
begin
  insert into public.profiles (id, display_name, role, course, period, departments, subject_codes)
  values (
    new.id,
    coalesce(nullif(trim(meta ->> 'display_name'), ''), split_part(new.email, '@', 1)),
    v_role,
    case when v_role in ('aluno', 'ex_aluno') then nullif(trim(meta ->> 'course'), '') end,
    case when v_role = 'aluno' and (meta ->> 'period') ~ '^[0-9]{1,2}$' then (meta ->> 'period')::smallint end,
    case when v_role = 'professor' and jsonb_typeof(meta -> 'departments') = 'array'
      then array(select distinct trim(d) from jsonb_array_elements_text(meta -> 'departments') d where trim(d) <> '') end,
    case when v_role = 'professor' and jsonb_typeof(meta -> 'subject_codes') = 'array'
      then array(select distinct upper(trim(c)) from jsonb_array_elements_text(meta -> 'subject_codes') c where trim(c) <> '') end
  )
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- O usuário pode corrigir o curso e o período depois; o tipo de vínculo, não.
grant update (course, period, departments, subject_codes) on public.profiles to authenticated;
