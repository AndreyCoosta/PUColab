-- 0010: notificações. Rode depois da 0009.
--
-- (Criada como 0009 na branch notificacoes; renumerada porque a main já tinha a 0009_perfil_vinculo.)
--
-- Três tipos:
--   platform → mensagem da plataforma, para todos ou para usuários escolhidos
--              (send_platform_notification; por enquanto só com a chave secreta, depois pelos admins)
--   comment  → alguém comentou no seu post (uma notificação por comentário)
--   upvote   → seu post recebeu upvote. UMA notificação por post: a cada novo upvote ela volta
--              para o topo (updated_at), fica não lida de novo e o número é atualizado.
-- As notificações nascem só por triggers/funções do banco: o cliente não consegue criar.
-- Cada usuário pode desligar tudo ou tipo por tipo (notification_settings); a tela para isso
-- vem com o perfil. Sem linha de preferência, vale o padrão: tudo ligado.

-- ========== Preferências ==========
create table public.notification_settings (
  user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  enabled boolean not null default true,   -- chave geral: false desliga todas
  platform boolean not null default true,
  comments boolean not null default true,
  upvotes boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.notification_settings enable row level security;
create policy "minhas preferencias de notificacao" on public.notification_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.notification_settings from anon, authenticated;
grant select on public.notification_settings to authenticated;
grant insert (user_id, enabled, platform, comments, upvotes, updated_at) on public.notification_settings to authenticated;
-- user_id entra no update porque o upsert reescreve a linha inteira; o RLS garante que é o próprio id.
grant update (user_id, enabled, platform, comments, upvotes, updated_at) on public.notification_settings to authenticated;

-- O usuário quer receber este tipo? (sem preferência salva = sim)
create function public.wants_notification(target uuid, kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.enabled and case kind
      when 'platform' then s.platform
      when 'comment' then s.comments
      when 'upvote' then s.upvotes
      else false end
      from public.notification_settings s
     where s.user_id = target
  ), true);
$$;
revoke execute on function public.wants_notification(uuid, text) from public, anon, authenticated;

-- ========== Notificações ==========
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,     -- quem recebe
  type text not null check (type in ('platform', 'comment', 'upvote')),
  item_id uuid references public.items(id) on delete cascade,                 -- post (comment/upvote)
  comment_id uuid references public.comments(id) on delete cascade,           -- comentário (comment)
  actor_id uuid references public.profiles(id) on delete set null,            -- quem comentou / último upvote
  title text check (title is null or char_length(title) between 1 and 120),  -- mensagem da plataforma
  body text check (body is null or char_length(body) <= 1000),
  count int not null default 1,                                               -- upvotes do post
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),                              -- ordem da lista
  constraint notifications_fields check (
    (type = 'platform' and title is not null and item_id is null)
    or (type = 'comment' and item_id is not null and comment_id is not null)
    or (type = 'upvote' and item_id is not null)
  )
);
create index notifications_user_recent_idx on public.notifications (user_id, updated_at desc);
create index notifications_item_id_idx on public.notifications (item_id);
create index notifications_comment_id_idx on public.notifications (comment_id);
create index notifications_actor_id_idx on public.notifications (actor_id);
-- Uma única notificação de upvote por post.
create unique index notifications_upvote_once on public.notifications (user_id, item_id) where type = 'upvote';

alter table public.notifications enable row level security;
create policy "minhas notificacoes" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "marcar minhas notificacoes" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;  -- só marcar como lida

-- ========== Gatilhos ==========

-- Comentário no post de outra pessoa → notifica o autor do post.
create function public.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post_owner uuid;
begin
  select author_id into post_owner from public.items where id = new.item_id;
  if post_owner is null or post_owner = new.author_id or not public.wants_notification(post_owner, 'comment') then
    return null;
  end if;
  insert into public.notifications (user_id, type, item_id, comment_id, actor_id)
  values (post_owner, 'comment', new.item_id, new.id, new.author_id);
  return null;
end $$;
create trigger comments_notify after insert on public.comments
  for each row execute function public.notify_comment();
revoke execute on function public.notify_comment() from public, anon, authenticated;

-- Upvote novo (ou voto que virou upvote) → atualiza a notificação única do post.
create function public.notify_upvote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post_owner uuid;
  ups int;
begin
  if new.value <> 1 or (tg_op = 'UPDATE' and old.value = 1) then
    return null;
  end if;
  select author_id into post_owner from public.items where id = new.item_id;
  if post_owner is null or post_owner = new.user_id or not public.wants_notification(post_owner, 'upvote') then
    return null;
  end if;
  select count(*) into ups from public.votes where item_id = new.item_id and value = 1;
  insert into public.notifications (user_id, type, item_id, actor_id, count)
  values (post_owner, 'upvote', new.item_id, new.user_id, ups)
  on conflict (user_id, item_id) where type = 'upvote'
  do update set count = excluded.count, actor_id = excluded.actor_id, updated_at = now(), read_at = null;
  return null;
end $$;
create trigger votes_notify after insert or update on public.votes
  for each row execute function public.notify_upvote();
revoke execute on function public.notify_upvote() from public, anon, authenticated;

-- ========== Mensagens da plataforma ==========
-- Envia para todos (p_user_ids nulo) ou para os usuários da lista; respeita as preferências.
-- Devolve quantas notificações foram criadas. Por enquanto só o servidor (chave secreta) chama;
-- quando existirem admins, a liberação para eles entra aqui.
create function public.send_platform_notification(p_title text, p_body text default null, p_user_ids uuid[] default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare created int;
begin
  insert into public.notifications (user_id, type, title, body)
  select p.id, 'platform', p_title, p_body
    from public.profiles p
   where (p_user_ids is null or p.id = any (p_user_ids))
     and public.wants_notification(p.id, 'platform');
  get diagnostics created = row_count;
  return created;
end $$;
revoke execute on function public.send_platform_notification(text, text, uuid[]) from public, anon, authenticated;
grant execute on function public.send_platform_notification(text, text, uuid[]) to service_role;

-- ========== Tempo real ==========
-- O sino atualiza sozinho quando chega notificação (o RLS vale também para o tempo real).
alter publication supabase_realtime add table public.notifications;
