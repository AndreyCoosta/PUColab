-- 0006: verificação dos arquivos com o VirusTotal. Rode depois da 0005.
-- (Criada como 0005 na branch teste-antivirus; renumerada porque a main já tinha a 0005_disciplinas.)
--
-- Fluxo: o material nasce "pending" e só o autor o vê. O servidor (src/lib/scan/) confere o
-- conteúdo do arquivo, consulta o VirusTotal e muda para "clean" (aparece para todos) ou
-- "blocked" (o arquivo é apagado do bucket). Essas colunas só mudam pelo servidor, com a
-- chave secreta: o cliente não tem permissão de escrita nelas (grants por coluna da 0002).

-- ========== Colunas ==========
alter table public.items
  add column scan_status text not null default 'pending'
    constraint items_scan_status check (scan_status in ('pending', 'clean', 'blocked')),
  add column scan_reason text,        -- motivo do bloqueio, mostrado ao autor
  add column scan_analysis_id text,   -- id da análise no VirusTotal, enquanto ela roda
  add column scan_checked_at timestamptz,
  add column file_sha256 text;

-- Fóruns não têm arquivo: ficam liberados. Materiais que já existiam entram na fila de análise.
update public.items set scan_status = 'clean' where kind = 'post';

-- Todo item novo começa no estado certo para o tipo, independente do que vier no insert.
create function public.items_scan_default() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.scan_status := case when new.kind = 'post' then 'clean' else 'pending' end;
  return new;
end $$;
create trigger items_scan_default before insert on public.items
  for each row execute function public.items_scan_default();
revoke execute on function public.items_scan_default() from public, anon, authenticated;

-- Fila de análise (o cron pega os pendentes mais antigos primeiro).
create index if not exists items_scan_pending_idx on public.items (scan_checked_at nulls first)
  where scan_status = 'pending';

-- ========== Quem vê o quê ==========
-- Material em análise ou bloqueado: só o autor vê.
alter policy "ler items" on public.items
  using (scan_status = 'clean' or author_id = (select auth.uid()));

-- ========== Downloads ==========
-- O bucket deixa de ser público: o download passa por /api/download/<id>, que só gera um link
-- temporário para arquivos aprovados.
update storage.buckets set public = false where id = 'materials';

-- O contador agora é incrementado pelo servidor nessa mesma rota, e só para material aprovado.
create or replace function public.increment_downloads(item uuid) returns void
language sql security definer set search_path = '' as $$
  update public.items set downloads = downloads + 1
   where id = item and kind = 'material' and scan_status = 'clean';
$$;
revoke execute on function public.increment_downloads(uuid) from public, anon, authenticated;
grant execute on function public.increment_downloads(uuid) to service_role;
