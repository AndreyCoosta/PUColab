-- 0008: votos (upvote/downvote) em comentários, iguais aos das publicações. Rode depois da 0007.
--
-- Mesmo modelo de public.votes (0001): cada usuário tem no máximo um voto por comentário
-- (+1 ou -1), só vê e mexe nos próprios votos, e comments.score é recalculado por trigger.
-- O cliente não consegue escrever score direto: comments só tem grant de insert (item_id, body)
-- e update (body) desde a 0002.

-- ========== Placar ==========
alter table public.comments add column score int not null default 0;

-- ========== Votos ==========
create table public.comment_votes (
  user_id uuid not null references public.profiles(id) default auth.uid(),
  comment_id uuid not null references public.comments(id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  primary key (user_id, comment_id)
);
create index comment_votes_comment_id_idx on public.comment_votes (comment_id);

alter table public.comment_votes enable row level security;
create policy "meus votos em comentarios" on public.comment_votes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.comment_votes from anon, authenticated;
grant select, insert, update, delete on public.comment_votes to authenticated;

-- ========== Mantém comments.score atualizado ==========
create function public.recalc_comment_score() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid := coalesce(new.comment_id, old.comment_id);
begin
  update public.comments
     set score = coalesce((select sum(value) from public.comment_votes where comment_id = target), 0)
   where id = target;
  return null;
end $$;
create trigger comment_votes_recalc after insert or update or delete on public.comment_votes
  for each row execute function public.recalc_comment_score();
revoke execute on function public.recalc_comment_score() from public, anon, authenticated;
