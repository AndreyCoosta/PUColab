-- 0024: feed paginado. Rode depois da 0023.
--
-- Antes o site baixava a tabela items inteira (com todos os comentários) ao abrir. Agora:
--   feed_page(...)        → uma página de publicações, já filtrada, buscada e ordenada no banco
--                           (Quentes, Recentes ou Populares). O site pede a próxima conforme rola.
--   subject_item_counts() → quantas publicações cada disciplina tem (para "Todas as matérias"
--                           e "Matérias já cursadas"), sem baixar as publicações.
-- As duas são SECURITY INVOKER: o RLS de items vale como num select comum (material em
-- verificação só para o autor, moderação etc.).

create function public.feed_page(
  p_kind text default null,       -- 'material' | 'post' | null (tudo)
  p_subject text default null,    -- código da disciplina, ou null
  p_ids uuid[] default null,      -- só estes ids (Salvos), ou null
  p_query text default null,      -- busca: título, código, nome da disciplina ou autor
  p_sort text default 'hot',      -- 'hot' | 'new' | 'top'
  p_offset integer default 0,
  p_limit integer default 15
) returns setof public.items
language sql stable set search_path = '' as $$
  select i.*
    from public.items i
   where (p_kind is null or i.kind = p_kind)
     and (p_subject is null or i.subject_code = p_subject)
     and (p_ids is null or i.id = any (p_ids))
     and (
       coalesce(p_query, '') = ''
       or i.title ilike '%' || p_query || '%'
       or i.subject_code ilike '%' || p_query || '%'
       or exists (select 1 from public.subjects s where s.code = i.subject_code and s.name ilike '%' || p_query || '%')
       or exists (select 1 from public.profiles p where p.id = i.author_id and p.display_name ilike '%' || p_query || '%')
     )
   order by
     -- Quentes: o mesmo cálculo que o site fazia (votos perdem peso com o tempo)
     case when p_sort = 'hot'
       then i.score / power(extract(epoch from (now() - i.created_at)) / 3600 + 2, 1.3) end desc nulls last,
     case when p_sort = 'top' then i.score end desc nulls last,
     i.created_at desc,
     i.id desc
   offset greatest(p_offset, 0)
   limit least(greatest(p_limit, 1), 50);
$$;
grant execute on function public.feed_page(text, text, uuid[], text, text, integer, integer) to anon, authenticated;

create function public.subject_item_counts()
returns table (subject_code text, materials bigint, posts bigint)
language sql stable set search_path = '' as $$
  select i.subject_code,
         count(*) filter (where i.kind = 'material'),
         count(*) filter (where i.kind = 'post')
    from public.items i
   group by i.subject_code;
$$;
grant execute on function public.subject_item_counts() to anon, authenticated;

-- Ordenações mais usadas.
create index if not exists items_created_at_idx on public.items (created_at desc, id desc);
create index if not exists items_score_idx on public.items (score desc, created_at desc);
