-- 0016: detalhes do evento no estilo do Google Agenda. Rode depois da 0015.
--
-- Dia inteiro, repetição (diária, semanal, mensal, anual ou dias úteis, com data de término
-- opcional), descrição, link de videochamada e cor. As repetições não viram linhas: o site
-- calcula as ocorrências a partir do evento original.
-- Evento de dia inteiro: starts_at é a meia-noite do primeiro dia e ends_at a meia-noite
-- do dia seguinte ao último (fim exclusivo), no fuso de quem criou.

alter table public.calendar_events
  add column all_day boolean not null default false,
  add column recurrence text not null default 'none'
    check (recurrence in ('none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly')),
  add column recurrence_until date,
  add column description text check (description is null or char_length(description) between 1 and 2000),
  add column meeting_url text check (meeting_url is null or (meeting_url ~* '^https?://' and char_length(meeting_url) <= 500)),
  add column color text check (color is null or color in ('tomate', 'flamingo', 'tangerina', 'banana', 'salvia', 'manjericao', 'pavao', 'mirtilo', 'lavanda', 'uva', 'grafite'));

-- Repetição só termina depois de começar.
alter table public.calendar_events
  add constraint calendar_events_until check (recurrence_until is null or recurrence_until >= (starts_at at time zone 'UTC')::date - 1);

grant insert (all_day, recurrence, recurrence_until, description, meeting_url, color) on public.calendar_events to authenticated;
grant update (all_day, recurrence, recurrence_until, description, meeting_url, color) on public.calendar_events to authenticated;
