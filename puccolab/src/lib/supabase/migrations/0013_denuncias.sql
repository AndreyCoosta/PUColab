-- 0013: denúncias de posts e comentários, e a permissão de admin. Rode depois da 0012.
--
-- Admin: profiles.is_admin. É uma PERMISSÃO, separada de profiles.role (que é o vínculo com a
-- PUC: aluno, ex-aluno, professor) — um admin também pode ser aluno ou professor. Ninguém vira
-- admin pelo site: só pelo SQL Editor (ver o fim deste arquivo). Por enquanto o admin só
-- recebe as notificações de denúncia; o painel de moderação vem depois.
--
-- Denúncia: qualquer usuário logado denuncia post/material ou comentário de OUTRA pessoa,
-- uma vez por conteúdo, com um motivo da lista e detalhes opcionais (obrigatórios em "outro").
-- A denúncia guarda uma cópia do conteúdo: se o autor apagar o post, a moderação ainda vê
-- o que foi denunciado. A contagem de denúncias NÃO é pública: só admins veem todas.

-- ========== Admin ==========
alter table public.profiles add column is_admin boolean not null default false;
-- O cliente não tem grant de update em is_admin (os grants de profiles são por coluna desde a 0002).

-- Quem está logado é admin? (sem parâmetro: não dá para perguntar sobre outra pessoa)
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ========== Denúncias ==========
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid default auth.uid() references public.profiles(id) on delete set null,
  -- Alvo: um post/material (item_id) OU um comentário (comment_id; item_id = post dele).
  target_type text not null check (target_type in ('item', 'comment')),
  item_id uuid references public.items(id) on delete set null,
  comment_id uuid references public.comments(id) on delete set null,
  -- Preenchidos pelo banco no momento da denúncia (o cliente não escolhe):
  target_author_id uuid references public.profiles(id) on delete set null,
  snapshot_title text,
  snapshot_body text,
  reason text not null check (reason in (
    'spam', 'assedio', 'odio', 'violencia', 'sexual', 'autolesao',
    'desinformacao', 'direitos_autorais', 'fraude_academica', 'dados_pessoais', 'outro'
  )),
  details text check (details is null or char_length(details) <= 1000),
  -- Moderação (usado pelo painel de admin, que ainda não existe):
  status text not null default 'pending' check (status in ('pending', 'reviewing', 'resolved', 'dismissed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint reports_outro_details check (reason <> 'outro' or char_length(trim(coalesce(details, ''))) >= 5)
);
create index reports_item_id_idx on public.reports (item_id);
create index reports_comment_id_idx on public.reports (comment_id);
create index reports_reporter_id_idx on public.reports (reporter_id);
create index reports_target_author_id_idx on public.reports (target_author_id);
create index reports_reviewed_by_idx on public.reports (reviewed_by);
create index reports_pending_idx on public.reports (created_at desc) where status = 'pending';
-- Uma denúncia por pessoa por conteúdo.
create unique index reports_once_item on public.reports (reporter_id, item_id) where target_type = 'item';
create unique index reports_once_comment on public.reports (reporter_id, comment_id) where target_type = 'comment';

-- Completa e valida a denúncia antes de gravar: o alvo existe e é visível para quem denuncia,
-- não é do próprio denunciante, e a cópia do conteúdo é guardada.
create function public.prepare_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t_author uuid;
  t_title text;
  t_body text;
  t_item uuid;
begin
  new.reporter_id := auth.uid();
  new.status := 'pending';
  new.reviewed_by := null;
  new.reviewed_at := null;
  new.details := nullif(trim(coalesce(new.details, '')), '');

  if new.target_type = 'item' then
    select i.author_id, i.title, i.body into t_author, t_title, t_body
      from public.items i where i.id = new.item_id and i.scan_status = 'clean';
    new.comment_id := null;
  else
    select c.author_id, c.body, c.item_id, i.title into t_author, t_body, t_item, t_title
      from public.comments c join public.items i on i.id = c.item_id
     where c.id = new.comment_id;
    new.item_id := t_item;
  end if;

  if t_author is null then
    raise exception 'Conteúdo não encontrado.' using errcode = 'P0002';
  end if;
  if t_author = new.reporter_id then
    raise exception 'Você não pode denunciar o próprio conteúdo.' using errcode = 'P0001';
  end if;
  new.target_author_id := t_author;
  new.snapshot_title := t_title;
  new.snapshot_body := left(t_body, 2000);
  return new;
end $$;
create trigger reports_prepare before insert on public.reports
  for each row execute function public.prepare_report();
revoke execute on function public.prepare_report() from public, anon, authenticated;

alter table public.reports enable row level security;
-- Cada um vê as próprias denúncias (para o site saber o que já foi denunciado); admins veem todas.
create policy "ver denuncias" on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));
create policy "denunciar" on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));
-- Mudar o status é só para admins (o painel usa isto depois).
create policy "moderar denuncias" on public.reports for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant insert (target_type, item_id, comment_id, reason, details) on public.reports to authenticated;
grant update (status, reviewed_by, reviewed_at) on public.reports to authenticated;

-- ========== Contagem (só admins) ==========
-- Uma linha por conteúdo denunciado, com o total de denúncias e quantas estão pendentes.
-- security_invoker: o RLS de reports vale aqui, então quem não é admin só "vê" as próprias.
create view public.reported_content with (security_invoker = true) as
select
  target_type,
  item_id,
  comment_id,
  target_author_id,
  max(snapshot_title) as title,
  count(*) as total_reports,
  count(*) filter (where status = 'pending') as pending_reports,
  array_agg(distinct reason) as reasons,
  max(created_at) as last_reported_at
from public.reports
group by target_type, item_id, comment_id, target_author_id;
revoke all on public.reported_content from anon, authenticated;
grant select on public.reported_content to authenticated;

-- ========== Notificação para admins ==========
-- Tipos novos: "report" (post/material denunciado) e "comment_report" (comentário denunciado).
-- Como os upvotes: UMA notificação por conteúdo e por admin, que volta para o topo e atualiza
-- o total a cada nova denúncia. O dono do conteúdo NÃO é avisado.
alter table public.notifications add column report_id uuid references public.reports(id) on delete set null;
create index notifications_report_id_idx on public.notifications (report_id);

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('platform', 'comment', 'upvote', 'comment_upvote', 'report', 'comment_report'));

alter table public.notifications drop constraint notifications_fields;
alter table public.notifications add constraint notifications_fields check (
  (type = 'platform' and title is not null and item_id is null)
  or (type = 'comment' and item_id is not null and comment_id is not null)
  or (type = 'upvote' and item_id is not null)
  or (type = 'comment_upvote' and item_id is not null and comment_id is not null)
  or (type = 'report' and item_id is not null)
  or (type = 'comment_report' and item_id is not null and comment_id is not null)
);
create unique index notifications_report_once on public.notifications (user_id, item_id) where type = 'report';
create unique index notifications_comment_report_once on public.notifications (user_id, comment_id) where type = 'comment_report';

-- Preferência nova: admins podem desligar os avisos de denúncia (padrão: ligado).
alter table public.notification_settings add column reports boolean not null default true;
grant insert (reports) on public.notification_settings to authenticated;
grant update (reports) on public.notification_settings to authenticated;

create or replace function public.wants_notification(target uuid, kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.enabled and case kind
      when 'platform' then s.platform
      when 'comment' then s.comments
      when 'upvote' then s.upvotes
      when 'comment_upvote' then s.upvotes
      when 'report' then s.reports
      when 'comment_report' then s.reports
      else false end
      from public.notification_settings s
     where s.user_id = target
  ), true);
$$;
revoke execute on function public.wants_notification(uuid, text) from public, anon, authenticated;

create function public.notify_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  kind text := case new.target_type when 'item' then 'report' else 'comment_report' end;
  total int;
begin
  if new.target_type = 'item' then
    select count(*) into total from public.reports where target_type = 'item' and item_id = new.item_id;
    insert into public.notifications (user_id, type, item_id, actor_id, report_id, count)
    select p.id, kind, new.item_id, new.reporter_id, new.id, total
      from public.profiles p
     where p.is_admin and p.id is distinct from new.reporter_id and public.wants_notification(p.id, kind)
    on conflict (user_id, item_id) where type = 'report'
    do update set count = excluded.count, actor_id = excluded.actor_id, report_id = excluded.report_id,
                  updated_at = now(), read_at = null;
  else
    select count(*) into total from public.reports where target_type = 'comment' and comment_id = new.comment_id;
    insert into public.notifications (user_id, type, item_id, comment_id, actor_id, report_id, count)
    select p.id, kind, new.item_id, new.comment_id, new.reporter_id, new.id, total
      from public.profiles p
     where p.is_admin and p.id is distinct from new.reporter_id and public.wants_notification(p.id, kind)
    on conflict (user_id, comment_id) where type = 'comment_report'
    do update set count = excluded.count, actor_id = excluded.actor_id, report_id = excluded.report_id,
                  updated_at = now(), read_at = null;
  end if;
  return null;
end $$;
create trigger reports_notify after insert on public.reports
  for each row execute function public.notify_report();
revoke execute on function public.notify_report() from public, anon, authenticated;

-- ========== Como tornar alguém admin (no SQL Editor) ==========
-- update public.profiles set is_admin = true
--  where id = (select id from auth.users where email = 'email@da.pessoa');
