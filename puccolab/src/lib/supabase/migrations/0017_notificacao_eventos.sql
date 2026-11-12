-- 0017: notificações de eventos do calendário. Rode depois da 0016.
--
-- Dois tipos novos:
--   event          → o professor (ou admin) marcou "Notificar os alunos" ao criar o evento:
--                    avisa quem cursa a disciplina (aluno com ela em user_subjects).
--   event_reminder → lembrete automático de PROVA e ENTREGA DE TRABALHO para quem cursa a
--                    disciplina: 7 dias antes, 1 dia antes e no dia (count = dias que faltam).
-- Os lembretes saem de send_event_reminders(), chamada de hora em hora pelo pg_cron (fim do
-- arquivo). As datas seguem o fuso de São Paulo. Cada aviso sai uma vez só (event_reminders_sent).
-- Preferência nova: notification_settings.events (padrão: ligado).
-- Mantém os tipos blocked e moderation, que já existem no banco (criados fora deste repositório)
-- com as mesmas regras de campos e de preferência.

-- ========== Evento: pedir notificação ao criar ==========
alter table public.calendar_events add column notify boolean not null default false;
grant insert (notify) on public.calendar_events to authenticated;

-- ========== Notificações: tipos e campos novos ==========
alter table public.notifications
  add column event_id uuid references public.calendar_events(id) on delete cascade,
  add column event_date date;   -- dia da ocorrência (lembretes de evento que se repete)
create index notifications_event_id_idx on public.notifications (event_id);

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('platform', 'comment', 'upvote', 'comment_upvote', 'report', 'comment_report', 'blocked', 'moderation', 'event', 'event_reminder'));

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
);

alter table public.notification_settings add column events boolean not null default true;
grant insert (events) on public.notification_settings to authenticated;
grant update (events) on public.notification_settings to authenticated;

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
      else false end
      from public.notification_settings s
     where s.user_id = target
  ), true);
$$;
revoke execute on function public.wants_notification(uuid, text) from public, anon, authenticated;

-- Quem cursa a disciplina: alunos com ela em "minhas disciplinas" (user_subjects, 0012).
create function public.subject_students(p_subject text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select us.user_id
    from public.user_subjects us
    join public.profiles p on p.id = us.user_id
   where us.subject_code = p_subject and p.role = 'aluno';
$$;
revoke execute on function public.subject_students(text) from public, anon, authenticated;

-- ========== Aviso ao criar ==========
create function public.notify_new_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.notify and new.subject_code is not null then
    insert into public.notifications (user_id, type, event_id, actor_id)
    select s, 'event', new.id, new.created_by
      from public.subject_students(new.subject_code) s
     where s is distinct from new.created_by and public.wants_notification(s, 'event');
  end if;
  return null;
end $$;
create trigger calendar_events_notify after insert on public.calendar_events
  for each row execute function public.notify_new_event();
revoke execute on function public.notify_new_event() from public, anon, authenticated;

-- ========== Lembretes de prova e entrega ==========
-- O evento acontece no dia d (fuso de São Paulo)? Mesmas regras de repetição do site.
create function public.event_occurs_on(e public.calendar_events, d date) returns boolean
language sql stable set search_path = '' as $$
  with s as (select (e.starts_at at time zone 'America/Sao_Paulo')::date as day)
  select case
    when d < s.day then false
    when e.recurrence_until is not null and d > e.recurrence_until then false
    when e.recurrence = 'none' then d = s.day
    when e.recurrence = 'daily' then true
    when e.recurrence = 'weekdays' then extract(isodow from d) < 6
    when e.recurrence = 'weekly' then (d - s.day) % 7 = 0
    when e.recurrence = 'monthly' then extract(day from d) = extract(day from s.day)
    when e.recurrence = 'yearly' then extract(month from d) = extract(month from s.day) and extract(day from d) = extract(day from s.day)
    else false end
  from s;
$$;

create table public.event_reminders_sent (
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  event_date date not null,
  days_before smallint not null,
  sent_at timestamptz not null default now(),
  primary key (event_id, event_date, days_before)
);
alter table public.event_reminders_sent enable row level security;   -- sem políticas: só o banco usa
revoke all on public.event_reminders_sent from anon, authenticated;

-- Manda os lembretes que faltam (7 dias, 1 dia e no dia). Só a partir das 7h de São Paulo,
-- para ninguém ser acordado; quem rodar depois no mesmo dia não repete (event_reminders_sent).
create function public.send_event_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  local_now timestamp := now() at time zone 'America/Sao_Paulo';
  today date := local_now::date;
  created int := 0;
  n int;
  r record;
begin
  if extract(hour from local_now) < 7 then
    return 0;
  end if;
  for r in
    select e.id, e.subject_code, b.days, today + b.days as d
      from public.calendar_events e
      cross join (values (7), (1), (0)) as b(days)
     where e.kind in ('prova', 'entrega')
       and e.subject_code is not null
       and public.event_occurs_on(e, today + b.days)
       and not exists (
         select 1 from public.event_reminders_sent x
          where x.event_id = e.id and x.event_date = today + b.days and x.days_before = b.days)
  loop
    insert into public.event_reminders_sent (event_id, event_date, days_before) values (r.id, r.d, r.days);
    insert into public.notifications (user_id, type, event_id, event_date, count)
    select s, 'event_reminder', r.id, r.d, r.days
      from public.subject_students(r.subject_code) s
     where public.wants_notification(s, 'event_reminder');
    get diagnostics n = row_count;
    created := created + n;
  end loop;
  return created;
end $$;
revoke execute on function public.send_event_reminders() from public, anon, authenticated;
grant execute on function public.send_event_reminders() to service_role;

-- ========== Agendamento (pg_cron) ==========
-- De hora em hora. Se o pg_cron não estiver disponível, a migração segue e avisa:
-- ative em Database → Extensions → pg_cron e rode só este bloco de novo.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('lembretes-de-eventos', '0 * * * *', 'select public.send_event_reminders()');
exception when others then
  raise notice 'pg_cron indisponível (%): ative a extensão e rode este bloco de novo.', sqlerrm;
end $$;
