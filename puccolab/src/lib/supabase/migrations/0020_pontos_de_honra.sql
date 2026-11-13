-- 0020: Pontos de honra. Rode depois da 0019.
--
-- Cada pessoa tem pontos que mostram o quanto ela contribui e o quanto a turma confia no que ela
-- posta. Os pontos aparecem ao lado do nome nos posts, materiais e comentários. Regras (em
-- public.honor_rules(), mudar lá muda tudo):
--   +5 por publicação (post ou material aprovado no antivírus)
--   +1 por comentário
--   +2 por upvote que OUTRA pessoa deu numa publicação sua (downvote: -2)
--   +1 por upvote que outra pessoa deu num comentário seu (downvote: -1)
--   -20 por denúncia confirmada por um admin (status 'resolved')
--   O total nunca fica abaixo de zero.
-- Os pontos são sempre recalculados do zero a partir dessas fontes (não é um extrato que acumula),
-- então apagar um post ou tirar um voto desfaz os pontos dele, e mudar uma regra vale para todos
-- rodando o recálculo do fim desta migração.

alter table public.profiles add column honor_points int not null default 0;
-- Leitura pública; escrita só pelo banco (o cliente não tem grant de update nesta coluna).
grant select (honor_points) on public.profiles to anon, authenticated;

-- ========== Regras ==========
create function public.honor_rules() returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'publication', 5,
    'comment', 1,
    'publication_vote', 2,
    'comment_vote', 1,
    'confirmed_report', -20
  );
$$;
grant execute on function public.honor_rules() to anon, authenticated;

-- De onde vêm os pontos de uma pessoa.
create function public.honor_breakdown(target uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb := public.honor_rules();
  pubs int;
  comments int;
  pub_votes int;
  comment_votes int;
  reports int;
begin
  select count(*) into pubs from public.items where author_id = target and scan_status = 'clean';
  select count(*) into comments from public.comments where author_id = target;
  select coalesce(sum(v.value), 0) into pub_votes
    from public.votes v join public.items i on i.id = v.item_id
   where i.author_id = target and v.user_id <> target and i.scan_status = 'clean';
  select coalesce(sum(v.value), 0) into comment_votes
    from public.comment_votes v join public.comments c on c.id = v.comment_id
   where c.author_id = target and v.user_id <> target;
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

create function public.refresh_honor(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pts int;
begin
  if target is null then return; end if;
  pts := (public.honor_breakdown(target) ->> 'points')::int;
  update public.profiles set honor_points = pts where id = target and honor_points is distinct from pts;
end $$;
revoke execute on function public.refresh_honor(uuid) from public, anon, authenticated;

-- ========== Gatilhos ==========
-- Voto em publicação: recalcula o autor dela.
create function public.honor_on_vote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.refresh_honor((select author_id from public.items where id = coalesce(new.item_id, old.item_id)));
  return null;
end $$;
create trigger votes_honor after insert or update or delete on public.votes
  for each row execute function public.honor_on_vote();

-- Voto em comentário: recalcula o autor dele.
create function public.honor_on_comment_vote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.refresh_honor((select author_id from public.comments where id = coalesce(new.comment_id, old.comment_id)));
  return null;
end $$;
create trigger comment_votes_honor after insert or update or delete on public.comment_votes
  for each row execute function public.honor_on_comment_vote();

-- Publicação criada, aprovada/bloqueada no antivírus ou apagada (os votos dela somem junto).
create function public.honor_on_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.refresh_honor(coalesce(new.author_id, old.author_id));
  return null;
end $$;
create trigger items_honor after insert or delete or update of scan_status on public.items
  for each row execute function public.honor_on_item();

-- Comentário criado ou apagado (os votos dele somem junto).
create function public.honor_on_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.refresh_honor(coalesce(new.author_id, old.author_id));
  return null;
end $$;
create trigger comments_honor after insert or delete on public.comments
  for each row execute function public.honor_on_comment();

-- Denúncia confirmada (ou desfeita) por um admin.
create function public.honor_on_report() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    perform public.refresh_honor(new.target_author_id);
  end if;
  return null;
end $$;
create trigger reports_honor after update of status on public.reports
  for each row execute function public.honor_on_report();

revoke execute on function public.honor_on_vote(), public.honor_on_comment_vote(), public.honor_on_item(),
  public.honor_on_comment(), public.honor_on_report() from public, anon, authenticated;

-- ========== Para o site ==========
-- Pontos de quem está logado e de onde vêm (o menu do perfil mostra).
create function public.my_honor() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then return null; end if;
  return public.honor_breakdown(auth.uid());
end $$;
revoke execute on function public.my_honor() from public, anon;
grant execute on function public.my_honor() to authenticated;

-- ========== Recálculo de todos ==========
-- Também serve para aplicar uma regra nova: rode de novo depois de mudar honor_rules().
select public.refresh_honor(id) from public.profiles;
