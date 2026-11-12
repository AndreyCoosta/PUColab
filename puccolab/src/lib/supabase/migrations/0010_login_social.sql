-- 0010: login com Google e Apple. Rode depois da 0009.
--
-- Quem entra pelo Google ou pela Apple não passa pela página de cadastro: os metadados trazem
-- o nome em full_name/name (não em display_name) e não trazem vínculo. O perfil nasce com o
-- nome do provedor e role null (permitido pela 0009, como os perfis antigos).
-- O nome é cortado em 40 caracteres, o limite de profiles.display_name (0002); sem isso, um
-- nome ou e-mail longo derrubava o cadastro inteiro.

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role text := nullif(trim(meta ->> 'role'), '');
begin
  insert into public.profiles (id, display_name, role, course, period, departments, subject_codes)
  values (
    new.id,
    left(coalesce(
      nullif(trim(meta ->> 'display_name'), ''),
      nullif(trim(meta ->> 'full_name'), ''),
      nullif(trim(meta ->> 'name'), ''),
      nullif(split_part(new.email, '@', 1), ''),
      'Usuário'
    ), 40),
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
