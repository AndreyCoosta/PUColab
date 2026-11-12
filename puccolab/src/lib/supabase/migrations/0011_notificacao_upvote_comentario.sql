-- 0011: notificação de upvote em comentário. Rode depois da 0010.
--
-- (Criada como 0010 na branch notificacoes; renumerada junto com a 0010_notificacoes.)
--
-- Novo tipo "comment_upvote", com a mesma regra do upvote em post: UMA notificação por
-- comentário, que volta para o topo, fica não lida de novo e atualiza o número a cada novo upvote.
-- Usa a mesma preferência dos upvotes em post (notification_settings.upvotes).

-- ========== Tipo novo ==========
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('platform', 'comment', 'upvote', 'comment_upvote'));

alter table public.notifications drop constraint notifications_fields;
alter table public.notifications add constraint notifications_fields check (
  (type = 'platform' and title is not null and item_id is null)
  or (type = 'comment' and item_id is not null and comment_id is not null)
  or (type = 'upvote' and item_id is not null)
  or (type = 'comment_upvote' and item_id is not null and comment_id is not null)
);

-- Uma única notificação de upvote por comentário.
create unique index notifications_comment_upvote_once on public.notifications (user_id, comment_id)
  where type = 'comment_upvote';

-- ========== Preferência ==========
create or replace function public.wants_notification(target uuid, kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.enabled and case kind
      when 'platform' then s.platform
      when 'comment' then s.comments
      when 'upvote' then s.upvotes
      when 'comment_upvote' then s.upvotes
      else false end
      from public.notification_settings s
     where s.user_id = target
  ), true);
$$;
revoke execute on function public.wants_notification(uuid, text) from public, anon, authenticated;

-- ========== Gatilho ==========
-- Upvote novo (ou voto que virou upvote) num comentário de outra pessoa → atualiza a
-- notificação única daquele comentário.
create function public.notify_comment_upvote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  comment_owner uuid;
  post_id uuid;
  ups int;
begin
  if new.value <> 1 or (tg_op = 'UPDATE' and old.value = 1) then
    return null;
  end if;
  select author_id, item_id into comment_owner, post_id from public.comments where id = new.comment_id;
  if comment_owner is null or comment_owner = new.user_id or not public.wants_notification(comment_owner, 'comment_upvote') then
    return null;
  end if;
  select count(*) into ups from public.comment_votes where comment_id = new.comment_id and value = 1;
  insert into public.notifications (user_id, type, item_id, comment_id, actor_id, count)
  values (comment_owner, 'comment_upvote', post_id, new.comment_id, new.user_id, ups)
  on conflict (user_id, comment_id) where type = 'comment_upvote'
  do update set count = excluded.count, actor_id = excluded.actor_id, updated_at = now(), read_at = null;
  return null;
end $$;
create trigger comment_votes_notify after insert or update on public.comment_votes
  for each row execute function public.notify_comment_upvote();
revoke execute on function public.notify_comment_upvote() from public, anon, authenticated;
