-- 0007: o autor não pode mais apagar o próprio arquivo no bucket. Rode depois da 0006.
--
-- Com a política "apagar material" (da 0002), o autor podia apagar o arquivo de um material
-- já aprovado e enviar outro no mesmo caminho: o item continuava "clean" e o download
-- liberava um arquivo que nunca passou pelo antivírus. Sem ela, o arquivo de um material
-- não muda depois de enviado (sobrescrever exige uma política de update, que nunca existiu).
-- Quem apaga arquivos agora é só o servidor, com a chave secreta (ex.: arquivo bloqueado).
drop policy if exists "apagar material" on storage.objects;
