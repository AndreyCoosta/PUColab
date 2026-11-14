-- 0028: inscrição nas disciplinas, aviso de novas postagens e regras das "já cursadas".
-- Rode depois da 0027.
--
-- Inscrição na página da disciplina, em dois modos:
--   cursando    → user_subjects ("Minhas disciplinas", 0012): avisos de provas e entregas,
--                 eventos no calendário e aviso de novas postagens.
--   interessado → subject_follows (nova): só aviso de novas postagens.
-- Os dois modos se excluem: entrar num tira do outro.
-- Professor: as disciplinas dele em user_subjects são as que ele leciona (dão direito a marcar
-- eventos, 0015). Por isso ele não se inscreve como "cursando" pelo site; só como interessado.
--
-- Aviso de nova postagem (tipo new_post): para quem está inscrito na disciplina (nos dois modos),
-- quando a publicação fica visível para a turma (fórum ao publicar; material depois do antivírus).
--
-- "Já cursadas" (0018): o período em que a disciplina foi cursada não pode passar do período em
-- que o aluno está (profiles.period).

-- ========== Interessado ==========
create table public.subject_follows (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  subject_code text not null references public.subjects(code) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, subject_code)
);
create index subject_follows_subject_code_idx on public.subject_follows (subject_code);

alter table public.subject_follows enable row level security;
create policy "minhas inscricoes" on public.subject_follows for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.subject_follows from anon, authenticated;
grant select, insert, delete on public.subject_follows to authenticated;

create function public.subject_follows_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.subject_follows where user_id = new.user_id) >= 200 then
    raise exception 'limite de inscrições atingido' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger subject_follows_limit before insert on public.subject_follows
  for each row execute function public.subject_follows_limit();
revoke execute on function public.subject_follows_limit() from public, anon, authenticated;

-- Um modo tira o outro.
create function public.subject_mode_exclusive() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'subject_follows' then
    delete from public.user_subjects where user_id = new.user_id and subject_code = new.subject_code;
  else
    delete from public.subject_follows where user_id = new.user_id and subject_code = new.subject_code;
  end if;
  return new;
end $$;
create trigger subject_follows_exclusive after insert on public.subject_follows
  for each row execute function public.subject_mode_exclusive();
create trigger user_subjects_exclusive after insert on public.user_subjects
  for each row execute function public.subject_mode_exclusive();
revoke execute on function public.subject_mode_exclusive() from public, anon, authenticated;

-- ========== Cursando: professor não se inscreve ==========
drop policy "minhas disciplinas" on public.user_subjects;
create policy "ler minhas disciplinas" on public.user_subjects for select to authenticated
  using (user_id = (select auth.uid()));
create policy "sair de disciplina" on public.user_subjects for delete to authenticated
  using (user_id = (select auth.uid()));
create policy "cursar disciplina" on public.user_subjects for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'professor')
  );

-- ========== Aviso de nova postagem ==========
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('platform', 'comment', 'upvote', 'comment_upvote', 'report', 'comment_report', 'blocked', 'moderation',
                  'event', 'event_reminder', 'new_post'));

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
create unique index notifications_new_post_once on public.notifications (user_id, item_id) where type = 'new_post';

-- Preferência: avisos das disciplinas em que a pessoa está inscrita (padrão: ligado).
alter table public.notification_settings add column subjects boolean not null default true;
grant insert (subjects) on public.notification_settings to authenticated;
grant update (subjects) on public.notification_settings to authenticated;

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

-- A publicação ficou visível para a turma: avisa quem está inscrito na disciplina.
-- (Publicação de teste ou tirada pela moderação não avisa ninguém; essas colunas vêm da
-- moderação e são lidas por to_jsonb para a função valer também num banco sem elas.)
create function public.notify_new_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new);
begin
  if new.scan_status <> 'clean' or (tg_op = 'UPDATE' and old.scan_status = 'clean') then return null; end if;
  if coalesce((j ->> 'is_test')::boolean, false) or j ->> 'suspended_at' is not null or j ->> 'removed_at' is not null then
    return null;
  end if;
  insert into public.notifications (user_id, type, item_id, actor_id)
  select u, 'new_post', new.id, new.author_id
    from (
      select user_id as u from public.user_subjects where subject_code = new.subject_code
      union
      select user_id from public.subject_follows where subject_code = new.subject_code
    ) inscritos
   where u is distinct from new.author_id and public.wants_notification(u, 'new_post')
  on conflict do nothing;
  return null;
end $$;
create trigger items_notify_new_post after insert or update of scan_status on public.items
  for each row execute function public.notify_new_post();
revoke execute on function public.notify_new_post() from public, anon, authenticated;

-- ========== Já cursadas: período até o atual ==========
create function public.completed_period_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare current_period smallint;
begin
  if new.period is null then return new; end if;
  select p.period into current_period from public.profiles p where p.id = new.user_id;
  if current_period is not null and new.period > current_period then
    raise exception 'período depois do atual' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger completed_subjects_period before insert or update of period on public.completed_subjects
  for each row execute function public.completed_period_check();
revoke execute on function public.completed_period_check() from public, anon, authenticated;
