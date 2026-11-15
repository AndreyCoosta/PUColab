-- 0029: conteúdo punido pela moderação para de render pontos de honra. Rode depois da 0028.
--
-- Pontos de honra (0020) x moderação (0025): uma publicação ou um comentário conta pontos
-- normalmente ATÉ receber alguma punição da moderação. Daí em diante, deixa de contar:
--   - publicação suspensa (suspended_at) ou removida (removed_at): sai o +5 e os votos dela;
--   - comentário removido (removed_at): sai o +1 e os votos dele.
-- Se a moderação restaurar o conteúdo, os pontos voltam (o cálculo é sempre do zero).
-- O resto continua igual: -20 por denúncia confirmada (uma por pessoa que denunciou) e
-- professor sem pontos (refresh_honor da 0025 da branch correção, que não é alterada aqui).

create or replace function public.honor_breakdown(target uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb := public.honor_rules();
  pubs int;
  comments int;
  pub_votes int;
  comment_votes int;
  reports int;
begin
  select count(*) into pubs from public.items
   where author_id = target and scan_status = 'clean' and suspended_at is null and removed_at is null;
  select count(*) into comments from public.comments
   where author_id = target and removed_at is null;
  select coalesce(sum(v.value), 0) into pub_votes
    from public.votes v join public.items i on i.id = v.item_id
   where i.author_id = target and v.user_id <> target and i.scan_status = 'clean'
     and i.suspended_at is null and i.removed_at is null;
  select coalesce(sum(v.value), 0) into comment_votes
    from public.comment_votes v join public.comments c on c.id = v.comment_id
   where c.author_id = target and v.user_id <> target and c.removed_at is null;
  select count(*) into reports from public.reports where target_author_id = target and status = 'resolved';
  return jsonb_build_object(
    'publications', pubs,
    'comments', comments,
    'publication_votes', pub_votes,
    'comment_votes', comment_votes,
    'confirmed_reports', reports,
    'points', greatest(0,
      pubs * (r ->> 'publication')::int
      + comments * (r ->> 'comment')::int
      + pub_votes * (r ->> 'publication_vote')::int
      + comment_votes * (r ->> 'comment_vote')::int
      + reports * (r ->> 'confirmed_report')::int)
  );
end $$;
revoke execute on function public.honor_breakdown(uuid) from public, anon, authenticated;

-- Os gatilhos também disparam quando a moderação suspende, remove ou restaura.
drop trigger items_honor on public.items;
create trigger items_honor after insert or delete or update of scan_status, suspended_at, removed_at on public.items
  for each row execute function public.honor_on_item();

drop trigger comments_honor on public.comments;
create trigger comments_honor after insert or delete or update of removed_at on public.comments
  for each row execute function public.honor_on_comment();

-- Recalcula quem tem conteúdo punido hoje.
select public.refresh_honor(id) from public.profiles
 where id in (select author_id from public.items where suspended_at is not null or removed_at is not null
              union select author_id from public.comments where removed_at is not null);
