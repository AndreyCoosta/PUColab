-- 0014: eventos do calendário (provas, monitorias, entregas...). Rode depois da 0013.
--
-- Todo mundo vê (inclusive quem não entrou). Só professor (profiles.role) ou admin
-- (profiles.is_admin, 0013) cria. Quem criou apaga ou edita o próprio evento; admin, qualquer um.
-- Atenção: o vínculo de professor ainda é declarado no cadastro, sem verificação.

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  subject_code text references public.subjects(code) on delete cascade,  -- null: evento geral
  kind text not null check (kind in ('prova', 'monitoria', 'entrega', 'aula', 'outro')),
  title text check (title is null or char_length(title) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz check (ends_at is null or ends_at > starts_at),
  location text check (location is null or char_length(location) between 1 and 120),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index calendar_events_starts_at_idx on public.calendar_events (starts_at);
create index calendar_events_subject_code_idx on public.calendar_events (subject_code);
create index calendar_events_created_by_idx on public.calendar_events (created_by);

-- Professor ou admin: quem pode marcar no calendário.
create function public.can_manage_calendar() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'professor' or p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;
revoke execute on function public.can_manage_calendar() from public, anon;
grant execute on function public.can_manage_calendar() to authenticated;

alter table public.calendar_events enable row level security;
create policy "ler eventos" on public.calendar_events for select using (true);
create policy "criar evento" on public.calendar_events for insert to authenticated
  with check (created_by = (select auth.uid()) and (select public.can_manage_calendar()));
create policy "editar evento" on public.calendar_events for update to authenticated
  using ((created_by = (select auth.uid()) and (select public.can_manage_calendar())) or (select public.is_admin()))
  with check ((created_by = (select auth.uid()) and (select public.can_manage_calendar())) or (select public.is_admin()));
create policy "apagar evento" on public.calendar_events for delete to authenticated
  using ((created_by = (select auth.uid()) and (select public.can_manage_calendar())) or (select public.is_admin()));

revoke all on public.calendar_events from anon, authenticated;
grant select on public.calendar_events to anon, authenticated;
grant insert (subject_code, kind, title, starts_at, ends_at, location) on public.calendar_events to authenticated;
grant update (subject_code, kind, title, starts_at, ends_at, location) on public.calendar_events to authenticated;
grant delete on public.calendar_events to authenticated;
