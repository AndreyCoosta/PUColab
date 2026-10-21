-- Disciplinas
create table public.subjects (
  code text primary key,
  name text not null,
  dept text not null default 'Outras'
);

-- Perfis (1 por usuário do Auth)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

-- Cria o perfil automaticamente no cadastro
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Materiais e posts na mesma tabela
create table public.items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('material','post')),
  subject_code text not null references public.subjects(code),
  title text not null,
  body text not null,            -- description (material) ou body (post)
  author_id uuid references public.profiles(id) default auth.uid(),
  author_name text not null,
  doc_type text,                 -- só material
  tag text,                      -- só post
  pages int default 1,
  downloads int not null default 0,
  score int not null default 0,
  created_at timestamptz not null default now()
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  author_id uuid references public.profiles(id) default auth.uid(),
  author_name text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.votes (
  user_id uuid not null references public.profiles(id) default auth.uid(),
  item_id uuid not null references public.items(id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  primary key (user_id, item_id)
);

create table public.saved_items (
  user_id uuid not null references public.profiles(id) default auth.uid(),
  item_id uuid not null references public.items(id) on delete cascade,
  primary key (user_id, item_id)
);

-- Mantém items.score atualizado a partir dos votos
create function public.recalc_score() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid := coalesce(new.item_id, old.item_id);
begin
  update public.items
     set score = coalesce((select sum(value) from public.votes where item_id = target), 0)
   where id = target;
  return null;
end $$;
create trigger votes_recalc after insert or update or delete on public.votes
  for each row execute function public.recalc_score();

-- ========== RLS (segurança) ==========
alter table public.subjects    enable row level security;
alter table public.profiles    enable row level security;
alter table public.items       enable row level security;
alter table public.comments    enable row level security;
alter table public.votes       enable row level security;
alter table public.saved_items enable row level security;

-- Leitura pública
create policy "ler subjects" on public.subjects for select using (true);
create policy "ler profiles" on public.profiles for select using (true);
create policy "ler items"    on public.items    for select using (true);
create policy "ler comments" on public.comments for select using (true);

-- Escrita só para logados
create policy "criar subject" on public.subjects for insert to authenticated with check (true);
create policy "criar item"    on public.items    for insert to authenticated with check (author_id = auth.uid());
create policy "editar item"   on public.items    for update to authenticated using (author_id = auth.uid());
create policy "apagar item"   on public.items    for delete to authenticated using (author_id = auth.uid());
create policy "criar comment" on public.comments for insert to authenticated with check (author_id = auth.uid());
create policy "editar perfil" on public.profiles for update to authenticated using (id = auth.uid());

-- Votos e salvos: cada um só vê e mexe nos seus
create policy "meus votos"  on public.votes       for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "meus salvos" on public.saved_items for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());