-- 0025: professor não tem pontos de honra. Rode depois da 0024.
--
-- Os pontos (0020) medem a contribuição dos alunos; para quem tem vínculo de professor eles
-- ficam vazios (null). O site já não mostra o selo quando os pontos são null (ao lado do nome
-- nos posts e comentários, e no menu do perfil), então o professor some de tudo isso.
-- Se o vínculo mudar, os pontos são recalculados na hora.

alter table public.profiles alter column honor_points drop not null;

create or replace function public.refresh_honor(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pts int;
begin
  if target is null then return; end if;
  if exists (select 1 from public.profiles where id = target and role = 'professor') then
    pts := null;
  else
    pts := (public.honor_breakdown(target) ->> 'points')::int;
  end if;
  update public.profiles set honor_points = pts where id = target and honor_points is distinct from pts;
end $$;
revoke execute on function public.refresh_honor(uuid) from public, anon, authenticated;

-- Menu do perfil: professor não tem pontos para mostrar.
create or replace function public.my_honor() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then return null; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and role = 'professor') then return null; end if;
  return public.honor_breakdown(auth.uid());
end $$;
revoke execute on function public.my_honor() from public, anon;
grant execute on function public.my_honor() to authenticated;

-- Conta criada ou vínculo trocado: recalcula (o perfil de professor nasce com 0, o padrão).
create function public.honor_on_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.refresh_honor(new.id);
  return null;
end $$;
create trigger profiles_honor after insert or update of role on public.profiles
  for each row execute function public.honor_on_profile();
revoke execute on function public.honor_on_profile() from public, anon, authenticated;

-- Professores que já existem.
select public.refresh_honor(id) from public.profiles where role = 'professor';
