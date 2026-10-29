-- 0003: ajustes apontados pelos alertas (Advisors) do Supabase. Rode depois da 0002.

-- ========== Segurança ==========
-- Funções de trigger não devem ficar expostas em /rest/v1/rpc. (increment_downloads
-- continua pública de propósito: é o contador de downloads.)
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.recalc_score() from public, anon, authenticated;

-- ========== Desempenho: índices nas chaves estrangeiras ==========
create index if not exists items_subject_code_idx on public.items (subject_code);
create index if not exists items_author_id_idx on public.items (author_id);
create index if not exists comments_item_id_idx on public.comments (item_id);
create index if not exists comments_author_id_idx on public.comments (author_id);
create index if not exists votes_item_id_idx on public.votes (item_id);
create index if not exists saved_items_item_id_idx on public.saved_items (item_id);

-- ========== Desempenho: auth.uid() calculado uma vez por consulta ==========
-- "(select auth.uid())" em vez de "auth.uid()": o Postgres avalia uma vez, não por linha.
-- Mesmas regras de antes, só reescritas.
alter policy "editar perfil" on public.profiles
  using (id = (select auth.uid()));

alter policy "criar item" on public.items
  with check (author_id = (select auth.uid()));
alter policy "editar item" on public.items
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
alter policy "apagar item" on public.items
  using (author_id = (select auth.uid()));

alter policy "criar comment" on public.comments
  with check (author_id = (select auth.uid()));
alter policy "editar comment" on public.comments
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
alter policy "apagar comment" on public.comments
  using (author_id = (select auth.uid()));

alter policy "meus votos" on public.votes
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "meus salvos" on public.saved_items
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter policy "enviar material" on storage.objects
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "apagar material" on storage.objects
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
