-- 0027: usuário não cadastra disciplina. Rode depois da 0026.
--
-- O catálogo vem da PUC (0005, 0019, 0023). Antes, qualquer pessoa logada podia criar uma
-- disciplina pelo "Não achei: cadastrar outra matéria" do Publicar; esse caminho saiu do site e
-- aqui sai também do banco. Disciplina nova entra por migração ou por um admin.

drop policy if exists "criar subject" on public.subjects;
revoke insert on public.subjects from anon, authenticated;

create policy "admin cria disciplina" on public.subjects for insert to authenticated
  with check ((select public.is_admin()));
grant insert (code, name, dept) on public.subjects to authenticated;
