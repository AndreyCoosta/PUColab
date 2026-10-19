-- Perfil do aluno, preenchido no onboarding
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  period smallint not null check (period between 1 and 12),
  course text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles: ler o próprio"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles: criar o próprio"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "profiles: editar o próprio"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);
