-- 0002: correções de segurança e dados que faltavam na 0001.
-- Rode inteiro no SQL Editor do Supabase, depois da 0001.

-- ========== Permissões base ==========
-- Explícitas para não depender dos grants automáticos do projeto. As seções abaixo
-- restringem colunas; quem decide quais linhas cada um vê/altera continua sendo o RLS.
grant select on public.subjects, public.profiles, public.items, public.comments to anon, authenticated;
grant delete on public.items, public.comments to authenticated;
grant select, insert, update, delete on public.votes, public.saved_items to authenticated;

-- ========== Perfis ==========

-- Nome de exibição vem do cadastro (metadata display_name); sem ele, usa o início do e-mail.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- Usuários criados antes da 0001 ficaram sem perfil (e sem perfil não conseguem postar).
insert into public.profiles (id, display_name)
select u.id, split_part(u.email, '@', 1)
  from auth.users u
 where not exists (select 1 from public.profiles p where p.id = u.id);

alter table public.profiles
  add constraint profiles_display_name_len check (char_length(display_name) between 1 and 40);

-- Só o nome pode ser editado pelo dono.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name) on public.profiles to authenticated;

-- ========== Disciplinas ==========

insert into public.subjects (code, name, dept) values
  ('INF1005', 'Fundamentos de Programação', 'Informática'),
  ('INF1010', 'Estrutura de Dados', 'Informática'),
  ('INF1023', 'Laboratório de Programação', 'Informática'),
  ('INF1034', 'Introdução à Computação', 'Informática'),
  ('INF1316', 'Sistemas Operacionais', 'Informática'),
  ('INF1400', 'Banco de Dados', 'Informática'),
  ('MAT1153', 'Cálculo a Uma Variável', 'Matemática'),
  ('MAT1154', 'Álgebra Linear', 'Matemática'),
  ('FIS1053', 'Física 1', 'Física'),
  ('TEO1000', 'Introdução ao Pensamento Cristão', 'Formação Humanística'),
  ('FIL1001', 'Introdução à Filosofia', 'Formação Humanística')
on conflict (code) do nothing;

-- Código no formato da PUC (3 letras + 4 dígitos) e nome com tamanho razoável.
alter table public.subjects
  add constraint subjects_code_format check (code ~ '^[A-Z]{3}[0-9]{4}$'),
  add constraint subjects_name_len check (char_length(name) between 3 and 120);

-- Usuário só cria disciplina em "Outras"; departamentos oficiais ficam com o admin.
drop policy "criar subject" on public.subjects;
create policy "criar subject" on public.subjects for insert to authenticated
  with check (dept = 'Outras');
revoke insert, update, delete on public.subjects from anon, authenticated;
grant insert (code, name) on public.subjects to authenticated;

-- ========== Itens ==========

-- O nome do autor passa a vir de profiles (antes era texto livre e dava pra se passar por outra pessoa).
alter table public.items drop column author_name;
alter table public.items alter column author_id set not null;
alter table public.items alter column pages drop default;
alter table public.items add column file_path text, add column file_name text;

alter table public.items
  add constraint items_title_len check (char_length(title) between 3 and 200),
  add constraint items_body_len check (char_length(body) between 1 and 10000),
  add constraint items_kind_fields check (
    (kind = 'material' and doc_type is not null and tag is null)
    or (kind = 'post' and tag is not null and doc_type is null and file_path is null)
  ),
  -- Arquivo tem que estar na pasta do próprio autor no bucket.
  add constraint items_file_owner check (file_path is null or file_path like author_id::text || '/%');

-- score e downloads só mudam pelos triggers/funções; o autor não pode editá-los direto.
revoke insert, update on public.items from anon, authenticated;
grant insert (kind, subject_code, title, body, doc_type, tag, pages, file_path, file_name)
  on public.items to authenticated;
grant update (title, body, doc_type, tag) on public.items to authenticated;

drop policy "editar item" on public.items;
create policy "editar item" on public.items for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());

-- Contador de downloads: qualquer visitante incrementa, mas só de 1 em 1.
create or replace function public.increment_downloads(item uuid) returns void
language sql security definer set search_path = '' as $$
  update public.items set downloads = downloads + 1 where id = item and kind = 'material';
$$;
revoke execute on function public.increment_downloads(uuid) from public;
grant execute on function public.increment_downloads(uuid) to anon, authenticated;

-- ========== Comentários ==========

alter table public.comments drop column author_name;
alter table public.comments alter column author_id set not null;
alter table public.comments
  add constraint comments_body_len check (char_length(body) between 1 and 5000);

revoke insert, update on public.comments from anon, authenticated;
grant insert (item_id, body) on public.comments to authenticated;
grant update (body) on public.comments to authenticated;

create policy "editar comment" on public.comments for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "apagar comment" on public.comments for delete to authenticated
  using (author_id = auth.uid());

-- ========== Votos e salvos ==========

alter table public.votes alter column user_id set not null;
alter table public.saved_items alter column user_id set not null;

-- ========== Storage (arquivos dos materiais) ==========

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'materials', 'materials', true, 20971520, -- 20 MB
  array[
    'application/pdf',
    'image/png', 'image/jpeg', 'image/webp',
    'text/plain',
    'application/zip',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do nothing;

-- Cada usuário envia e apaga só dentro da pasta <uid>/; leitura é pública (bucket público).
create policy "enviar material" on storage.objects for insert to authenticated
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "apagar material" on storage.objects for delete to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = auth.uid()::text);
