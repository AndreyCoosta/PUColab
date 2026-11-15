-- 0029: conta de admin — painel de controle, moderação e área de testes. Rode depois da 0028.
-- (Nasceu na branch de moderação como 0018 e depois 0024; foi renumerada para vir depois das
-- 0024–0028 da main. Mantém o tipo de aviso new_post e a preferência subjects da 0028.)
-- (Criada como 0014 e depois 0017; renumerada porque a main já usa 0014–0017 para o calendário.
--  As regras de tipo de notificação abaixo já incluem os tipos do calendário, event e event_reminder.)
--
-- O que entra:
--   • Quem é admin deixa de ser público (profiles.is_admin sai da leitura geral).
--   • Publicações de TESTE (items.is_test): só admins veem; servem para testar comentários,
--     votos, denúncias, antivírus e notificações sem aparecer para o público.
--   • Suspensão de publicação pela moderação (items.suspended_*): some para o público, o autor
--     é avisado e continua vendo com o motivo.
--   • Notificações: is_test (amarelas, só de teste), "blocked" (material bloqueado pelo antivírus,
--     para admins) e "moderation" (aviso ao autor quando a moderação suspende/reativa/apaga).
--   • Funções do painel (todas conferem is_admin() antes de fazer qualquer coisa):
--     visão geral, fila de denúncias, conteúdo moderado, suspender/reativar, status de denúncia,
--     busca de usuários e envio de notificação com filtro (todos, matéria, vínculo, curso, pessoas).

-- ========== Quem é admin fica privado ==========
-- Antes, qualquer um conseguia listar os admins lendo profiles.is_admin. Agora a leitura é por
-- coluna; o próprio usuário descobre se é admin pela função is_admin() (0013).
revoke select on public.profiles from anon, authenticated;
grant select (id, display_name, created_at, role, course, period, departments) on public.profiles to anon, authenticated;

-- ========== Publicações de teste e suspensão ==========
alter table public.items
  add column is_test boolean not null default false,
  add column suspended_at timestamptz,
  add column suspended_by uuid references public.profiles(id) on delete set null,
  add column suspension_reason text check (suspension_reason is null or char_length(suspension_reason) <= 500);
create index items_suspended_by_idx on public.items (suspended_by);
create index items_is_test_idx on public.items (is_test) where is_test;
grant insert (is_test) on public.items to authenticated;

-- Só admin cria publicação de teste.
alter policy "criar item" on public.items
  with check (author_id = (select auth.uid()) and (not is_test or (select public.is_admin())));

-- Público: aprovado no antivírus, não é teste e não está suspenso. O autor sempre vê o seu.
alter policy "ler items" on public.items
  using ((scan_status = 'clean' and not is_test and suspended_at is null) or author_id = (select auth.uid()));
-- Admins também veem as de teste e as suspensas (as bloqueadas de outros ficam só no painel).
create policy "admins leem testes e suspensos" on public.items for select to authenticated
  using ((is_test or suspended_at is not null) and (select public.is_admin()));

-- Comentários só aparecem (e só podem ser feitos) em publicações que a pessoa consegue ver:
-- assim os comentários de posts de teste ou suspensos não vazam.
alter policy "ler comments" on public.comments
  using (exists (select 1 from public.items i where i.id = comments.item_id));
alter policy "criar comment" on public.comments
  with check (author_id = (select auth.uid()) and exists (select 1 from public.items i where i.id = comments.item_id));

-- Download conta só de material público (o servidor libera admin em /api/download).
create or replace function public.increment_downloads(item uuid) returns void
language sql security definer set search_path = '' as $$
  update public.items set downloads = downloads + 1
   where id = item and kind = 'material' and scan_status = 'clean' and not is_test and suspended_at is null;
$$;
revoke execute on function public.increment_downloads(uuid) from public, anon, authenticated;
grant execute on function public.increment_downloads(uuid) to service_role;

-- ========== Notificações: teste, bloqueio e moderação ==========
alter table public.notifications add column is_test boolean not null default false;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'platform', 'comment', 'upvote', 'comment_upvote', 'report', 'comment_report', 'blocked', 'moderation',
  'event', 'event_reminder', 'new_post'
));
alter table public.notifications drop constraint notifications_fields;
alter table public.notifications add constraint notifications_fields check (
  (type = 'platform' and title is not null and item_id is null)
  or (type = 'comment' and item_id is not null and comment_id is not null)
  or (type = 'upvote' and item_id is not null)
  or (type = 'comment_upvote' and item_id is not null and comment_id is not null)
  or (type = 'report' and item_id is not null)
  or (type = 'comment_report' and item_id is not null and comment_id is not null)
  or (type = 'blocked' and item_id is not null)
  or (type = 'moderation' and title is not null)
  or (type = 'event' and event_id is not null)
  or (type = 'event_reminder' and event_id is not null and event_date is not null)
  or (type = 'new_post' and item_id is not null)
);
create unique index notifications_blocked_once on public.notifications (user_id, item_id) where type = 'blocked';

create or replace function public.wants_notification(target uuid, kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.enabled and case kind
      when 'platform' then s.platform
      when 'moderation' then s.platform
      when 'comment' then s.comments
      when 'upvote' then s.upvotes
      when 'comment_upvote' then s.upvotes
      when 'report' then s.reports
      when 'comment_report' then s.reports
      when 'blocked' then s.reports
      when 'event' then s.events
      when 'event_reminder' then s.events
      when 'new_post' then s.subjects
      else false end
      from public.notification_settings s
     where s.user_id = target
  ), true);
$$;
revoke execute on function public.wants_notification(uuid, text) from public, anon, authenticated;

-- Os gatilhos de antes passam a marcar is_test quando a publicação é de teste.
create or replace function public.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post_owner uuid;
  test boolean;
begin
  select author_id, is_test into post_owner, test from public.items where id = new.item_id;
  if post_owner is null or post_owner = new.author_id or not public.wants_notification(post_owner, 'comment') then
    return null;
  end if;
  insert into public.notifications (user_id, type, item_id, comment_id, actor_id, is_test)
  values (post_owner, 'comment', new.item_id, new.id, new.author_id, test);
  return null;
end $$;

create or replace function public.notify_upvote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post_owner uuid;
  test boolean;
  ups int;
begin
  if new.value <> 1 or (tg_op = 'UPDATE' and old.value = 1) then
    return null;
  end if;
  select author_id, is_test into post_owner, test from public.items where id = new.item_id;
  if post_owner is null or post_owner = new.user_id or not public.wants_notification(post_owner, 'upvote') then
    return null;
  end if;
  select count(*) into ups from public.votes where item_id = new.item_id and value = 1;
  insert into public.notifications (user_id, type, item_id, actor_id, count, is_test)
  values (post_owner, 'upvote', new.item_id, new.user_id, ups, test)
  on conflict (user_id, item_id) where type = 'upvote'
  do update set count = excluded.count, actor_id = excluded.actor_id, is_test = excluded.is_test,
                updated_at = now(), read_at = null;
  return null;
end $$;

create or replace function public.notify_comment_upvote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  comment_owner uuid;
  post_id uuid;
  test boolean;
  ups int;
begin
  if new.value <> 1 or (tg_op = 'UPDATE' and old.value = 1) then
    return null;
  end if;
  select c.author_id, c.item_id, i.is_test into comment_owner, post_id, test
    from public.comments c join public.items i on i.id = c.item_id
   where c.id = new.comment_id;
  if comment_owner is null or comment_owner = new.user_id or not public.wants_notification(comment_owner, 'comment_upvote') then
    return null;
  end if;
  select count(*) into ups from public.comment_votes where comment_id = new.comment_id and value = 1;
  insert into public.notifications (user_id, type, item_id, comment_id, actor_id, count, is_test)
  values (comment_owner, 'comment_upvote', post_id, new.comment_id, new.user_id, ups, test)
  on conflict (user_id, comment_id) where type = 'comment_upvote'
  do update set count = excluded.count, actor_id = excluded.actor_id, is_test = excluded.is_test,
                updated_at = now(), read_at = null;
  return null;
end $$;

create or replace function public.notify_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  kind text := case new.target_type when 'item' then 'report' else 'comment_report' end;
  test boolean;
  total int;
begin
  select coalesce(i.is_test, false) into test from public.items i where i.id = new.item_id;
  test := coalesce(test, false);
  if new.target_type = 'item' then
    select count(*) into total from public.reports where target_type = 'item' and item_id = new.item_id;
    insert into public.notifications (user_id, type, item_id, actor_id, report_id, count, is_test)
    select p.id, kind, new.item_id, new.reporter_id, new.id, total, test
      from public.profiles p
     where p.is_admin and p.id is distinct from new.reporter_id and public.wants_notification(p.id, kind)
    on conflict (user_id, item_id) where type = 'report'
    do update set count = excluded.count, actor_id = excluded.actor_id, report_id = excluded.report_id,
                  is_test = excluded.is_test, updated_at = now(), read_at = null;
  else
    select count(*) into total from public.reports where target_type = 'comment' and comment_id = new.comment_id;
    insert into public.notifications (user_id, type, item_id, comment_id, actor_id, report_id, count, is_test)
    select p.id, kind, new.item_id, new.comment_id, new.reporter_id, new.id, total, test
      from public.profiles p
     where p.is_admin and p.id is distinct from new.reporter_id and public.wants_notification(p.id, kind)
    on conflict (user_id, comment_id) where type = 'comment_report'
    do update set count = excluded.count, actor_id = excluded.actor_id, report_id = excluded.report_id,
                  is_test = excluded.is_test, updated_at = now(), read_at = null;
  end if;
  return null;
end $$;

-- Material bloqueado pelo antivírus → aviso vermelho para os admins (um por material).
-- O título vai na própria notificação: o material bloqueado de outra pessoa não é legível
-- pelo admin no feed (ele aparece só no painel).
create or replace function public.notify_blocked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.scan_status <> 'blocked' or old.scan_status = 'blocked' then
    return null;
  end if;
  insert into public.notifications (user_id, type, item_id, title, body, is_test)
  select p.id, 'blocked', new.id, left(new.title, 120), left(new.scan_reason, 1000), new.is_test
    from public.profiles p
   where p.is_admin and public.wants_notification(p.id, 'blocked')
  on conflict (user_id, item_id) where type = 'blocked'
  do update set title = excluded.title, body = excluded.body, updated_at = now(), read_at = null;
  return null;
end $$;
create trigger items_notify_blocked after update of scan_status on public.items
  for each row execute function public.notify_blocked();
revoke execute on function public.notify_blocked() from public, anon, authenticated;

-- ========== Funções do painel (só admins) ==========
-- Todas são security definer e começam conferindo is_admin(); quem não é admin recebe erro.

-- Números da visão geral (publicações de teste ficam de fora, menos na contagem própria).
create function public.admin_overview() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return json_build_object(
    'users', (select count(*) from public.profiles),
    'admins', (select count(*) from public.profiles where is_admin),
    'posts', (select count(*) from public.items where kind = 'post' and not is_test),
    'materials', (select count(*) from public.items where kind = 'material' and not is_test),
    'comments', (select count(*) from public.comments c join public.items i on i.id = c.item_id where not i.is_test),
    'open_reports', (select count(*) from public.reports where status in ('pending', 'reviewing')),
    'blocked', (select count(*) from public.items where scan_status = 'blocked' and not is_test),
    'scanning', (select count(*) from public.items where scan_status = 'pending' and not is_test),
    'suspended', (select count(*) from public.items where suspended_at is not null and not is_test),
    'test_items', (select count(*) from public.items where is_test)
  );
end $$;

-- Fila de denúncias, agrupada por conteúdo. p_filter: 'open' (pendentes/em análise), 'closed' ou 'all'.
-- Conteúdo apagado continua na fila (pela cópia guardada), um grupo por denúncia.
create function public.admin_report_queue(p_filter text default 'open')
returns table (
  key uuid, target_type text, item_id uuid, comment_id uuid, item_kind text,
  title text, body text, author_name text, total int, open_count int, reasons text[],
  last_reported_at timestamptz, report_ids uuid[], target_exists boolean, item_suspended boolean, item_is_test boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return query
  with g as (
    select
      case r.target_type when 'item' then coalesce(r.item_id, r.id) else coalesce(r.comment_id, r.id) end as k,
      r.target_type as t,
      (array_agg(r.item_id))[1] as iid,
      (array_agg(r.comment_id))[1] as cid,
      (array_agg(r.target_author_id))[1] as aid,
      (array_agg(r.snapshot_title order by r.created_at desc))[1] as st,
      (array_agg(r.snapshot_body order by r.created_at desc))[1] as sb,
      count(*)::int as n,
      (count(*) filter (where r.status in ('pending', 'reviewing')))::int as n_open,
      array_agg(distinct r.reason) as rs,
      max(r.created_at) as last_at,
      array_agg(r.id order by r.created_at desc) as ids
    from public.reports r
    group by 1, 2
  )
  select g.k, g.t, g.iid, g.cid, i.kind, g.st, g.sb, p.display_name, g.n, g.n_open, g.rs, g.last_at, g.ids,
         case g.t when 'item' then i.id is not null
                  else exists (select 1 from public.comments c where c.id = g.cid) end,
         coalesce(i.suspended_at is not null, false),
         coalesce(i.is_test, false)
    from g
    left join public.items i on i.id = g.iid
    left join public.profiles p on p.id = g.aid
   where p_filter = 'all' or (p_filter = 'open' and g.n_open > 0) or (p_filter = 'closed' and g.n_open = 0)
   order by (g.n_open > 0) desc, g.n_open desc, g.last_at desc;
end $$;

-- Muda o status de um grupo de denúncias (os ids vêm da fila).
create function public.admin_set_report_status(p_report_ids uuid[], p_status text) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  if p_status not in ('pending', 'reviewing', 'resolved', 'dismissed') then
    raise exception 'Status inválido.' using errcode = '22023';
  end if;
  update public.reports
     set status = p_status,
         reviewed_by = case when p_status = 'pending' then null else auth.uid() end,
         reviewed_at = case when p_status = 'pending' then null else now() end
   where id = any (p_report_ids) and status <> p_status;
  get diagnostics n = row_count;
  return n;
end $$;

-- Conteúdo fora do ar: materiais bloqueados ou em análise no antivírus, e publicações suspensas.
create function public.admin_moderation_items()
returns table (
  id uuid, kind text, title text, subject_code text, author_name text, scan_status text, scan_reason text,
  suspended_at timestamptz, suspension_reason text, suspended_by_name text, is_test boolean, created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return query
  select i.id, i.kind, i.title, i.subject_code, a.display_name, i.scan_status, i.scan_reason,
         i.suspended_at, i.suspension_reason, s.display_name, i.is_test, i.created_at
    from public.items i
    left join public.profiles a on a.id = i.author_id
    left join public.profiles s on s.id = i.suspended_by
   where i.scan_status in ('blocked', 'pending') or i.suspended_at is not null
   order by coalesce(i.suspended_at, i.created_at) desc;
end $$;

-- Suspende uma publicação: some para o público, as denúncias abertas dela viram "resolvidas"
-- e o autor recebe um aviso com o motivo.
create function public.admin_suspend_item(p_item uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_author uuid;
  v_title text;
  v_test boolean;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  update public.items
     set suspended_at = now(), suspended_by = auth.uid(), suspension_reason = left(v_reason, 500)
   where id = p_item and suspended_at is null
  returning author_id, title, is_test into v_author, v_title, v_test;
  if not found then raise exception 'Publicação não encontrada ou já suspensa.' using errcode = 'P0002'; end if;
  update public.reports set status = 'resolved', reviewed_by = auth.uid(), reviewed_at = now()
   where target_type = 'item' and item_id = p_item and status in ('pending', 'reviewing');
  if v_author <> auth.uid() then
    insert into public.notifications (user_id, type, item_id, title, body, is_test)
    values (v_author, 'moderation', p_item, 'Sua publicação foi suspensa pela moderação',
            left('“' || v_title || '”' || coalesce(' — Motivo: ' || v_reason, ''), 1000), v_test);
  end if;
end $$;

create function public.admin_unsuspend_item(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_author uuid;
  v_title text;
  v_test boolean;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  update public.items
     set suspended_at = null, suspended_by = null, suspension_reason = null
   where id = p_item and suspended_at is not null
  returning author_id, title, is_test into v_author, v_title, v_test;
  if not found then raise exception 'Publicação não encontrada ou não está suspensa.' using errcode = 'P0002'; end if;
  if v_author <> auth.uid() then
    insert into public.notifications (user_id, type, item_id, title, body, is_test)
    values (v_author, 'moderation', p_item, 'Sua publicação foi reativada', '“' || v_title || '” voltou a aparecer para todos.', v_test);
  end if;
end $$;

-- Busca de usuários por nome ou e-mail (para mandar notificação a pessoas específicas).
create function public.admin_search_users(p_query text)
returns table (id uuid, display_name text, email text, role text, course text)
language plpgsql stable security definer set search_path = '' as $$
declare q text := '%' || replace(replace(trim(coalesce(p_query, '')), '%', ''), '_', '') || '%';
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return query
  select p.id, p.display_name, u.email::text, p.role, p.course
    from public.profiles p join auth.users u on u.id = p.id
   where p.display_name ilike q or u.email ilike q
   order by p.display_name
   limit 20;
end $$;

-- Público de uma notificação geral. p_audience:
--   all · admins · roles (aluno/ex_aluno/professor) · courses · subjects (Minhas disciplinas) · users (ids)
create function public.admin_audience(p_audience text, p_values text[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p
   where case p_audience
     when 'all' then true
     when 'admins' then p.is_admin
     when 'roles' then p.role = any (p_values)
     when 'courses' then p.course = any (p_values)
     when 'subjects' then exists (
       select 1 from public.user_subjects us where us.user_id = p.id and us.subject_code = any (p_values))
     when 'users' then p.id::text = any (p_values)
     else false end;
$$;
revoke execute on function public.admin_audience(text, text[]) from public, anon, authenticated;

-- Quantas pessoas receberiam (antes de enviar).
create function public.admin_broadcast_preview(p_audience text, p_values text[] default '{}') returns int
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return (select count(*) from public.admin_audience(p_audience, p_values));
end $$;

-- Envia a notificação da plataforma. Com p_test = true vai só para quem enviou, marcada como
-- teste (amarela) e sem olhar as preferências — serve para conferir que a entrega funciona.
create function public.admin_broadcast(
  p_title text, p_body text, p_audience text, p_values text[] default '{}', p_test boolean default false
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_title text := trim(coalesce(p_title, ''));
  v_body text := nullif(trim(coalesce(p_body, '')), '');
  n int;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  if char_length(v_title) not between 1 and 120 then raise exception 'Título de 1 a 120 caracteres.' using errcode = '22023'; end if;
  if v_body is not null and char_length(v_body) > 1000 then raise exception 'Texto de até 1000 caracteres.' using errcode = '22023'; end if;
  if p_test then
    insert into public.notifications (user_id, type, title, body, actor_id, is_test)
    values (auth.uid(), 'platform', v_title, v_body, auth.uid(), true);
    return 1;
  end if;
  insert into public.notifications (user_id, type, title, body, actor_id)
  select a.id, 'platform', v_title, v_body, auth.uid()
    from public.admin_audience(p_audience, p_values) a(id)
   where public.wants_notification(a.id, 'platform');
  get diagnostics n = row_count;
  return n;
end $$;

-- Permissões: chamáveis por quem está logado (a checagem de admin é dentro de cada uma).
revoke execute on function public.admin_overview() from public, anon;
revoke execute on function public.admin_report_queue(text) from public, anon;
revoke execute on function public.admin_set_report_status(uuid[], text) from public, anon;
revoke execute on function public.admin_moderation_items() from public, anon;
revoke execute on function public.admin_suspend_item(uuid, text) from public, anon;
revoke execute on function public.admin_unsuspend_item(uuid) from public, anon;
revoke execute on function public.admin_search_users(text) from public, anon;
revoke execute on function public.admin_broadcast_preview(text, text[]) from public, anon;
revoke execute on function public.admin_broadcast(text, text, text, text[], boolean) from public, anon;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_report_queue(text) to authenticated;
grant execute on function public.admin_set_report_status(uuid[], text) to authenticated;
grant execute on function public.admin_moderation_items() to authenticated;
grant execute on function public.admin_suspend_item(uuid, text) to authenticated;
grant execute on function public.admin_unsuspend_item(uuid) to authenticated;
grant execute on function public.admin_search_users(text) to authenticated;
grant execute on function public.admin_broadcast_preview(text, text[]) to authenticated;
grant execute on function public.admin_broadcast(text, text, text, text[], boolean) to authenticated;
