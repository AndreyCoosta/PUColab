-- 0035: ajustes da moderação depois dos testes. Rode depois da 0034.
--
-- 1. Remover um post que estava suspenso (durante a análise) limpa a suspensão: a remoção é a
--    decisão final. Antes, "Restaurar" tirava só a remoção e o post continuava escondido.
-- 2. "Restaurar" um conteúdo removido por um caso é rever a decisão: os motivos confirmados viram
--    absolvidos e as denúncias, improcedentes (igual ao apelo aceito). Antes o autor ficava com o
--    -20 por denúncia e não podia mais apelar, porque o conteúdo já não estava punido.
-- 3. Apelo pendente se fecha sozinho (como aceito) quando a decisão é desfeita por outro caminho:
--    restaurar, reativar, retirar ou substituir a punição da conta.
-- 4. Publicação removida ou suspensa: some o aviso de "nova publicação" de quem é inscrito.
-- 5. O aviso de "Novo apelo" segue a preferência de avisos de moderação dos admins (a mesma das
--    denúncias), e não mais a dos avisos da plataforma.
-- (A referência a uma publicação indisponível é tratada no site, em RefText.)

-- ========== 1. Remover limpa a suspensão ==========
create function public.removal_clears_suspension() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.removed_at is not null and old.removed_at is null then
    new.suspended_at := null;
    new.suspended_by := null;
    new.suspension_reason := null;
  end if;
  return new;
end $$;
revoke execute on function public.removal_clears_suspension() from public, anon, authenticated;
create trigger items_removal_clears_suspension before update of removed_at on public.items
  for each row execute function public.removal_clears_suspension();

-- Os que já estão com as duas marcas.
update public.items set suspended_at = null, suspended_by = null, suspension_reason = null
 where removed_at is not null and suspended_at is not null;

-- ========== 2. Restaurar desfaz a decisão do caso ==========
create or replace function public.admin_restore_content(p_target_type text, p_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_author uuid;
  v_title text;
  v_test boolean;
  v_item uuid;
  v_case uuid;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  if p_target_type = 'item' then
    update public.items set removed_at = null, removed_by = null, removal_reasons = null, removal_note = null
     where id = p_id and removed_at is not null
    returning author_id, title, is_test into v_author, v_title, v_test;
    if not found then raise exception 'Publicação não encontrada ou não está removida.' using errcode = 'P0002'; end if;
    v_item := p_id;
  else
    update public.comments set removed_at = null, removed_by = null, removal_reasons = null, removal_note = null
     where id = p_id and removed_at is not null
    returning author_id, item_id into v_author, v_item;
    if not found then raise exception 'Comentário não encontrado ou não está removido.' using errcode = 'P0002'; end if;
    select title, is_test into v_title, v_test from public.items where id = v_item;
  end if;
  insert into public.notifications (user_id, type, item_id, comment_id, title, body, is_test)
  values (v_author, 'moderation', v_item, case when p_target_type = 'comment' then p_id end,
          case when p_target_type = 'item' then 'Sua publicação foi restaurada' else 'Seu comentário foi restaurado' end,
          left('“' || coalesce(v_title, 'Publicação') || '” voltou a aparecer para todos.'
               || coalesce(' ' || nullif(trim(coalesce(p_note, '')), ''), ''), 1000),
          coalesce(v_test, false));
  -- Remoção que veio de um caso: restaurar é rever a decisão. Os motivos confirmados viram
  -- absolvidos e as denúncias deles, improcedentes (sai o -20 dos pontos de honra do autor).
  select id into v_case from public.moderation_cases
   where outcome = 'punished'
     and ((p_target_type = 'item' and target_type = 'item' and item_id = p_id)
          or (p_target_type = 'comment' and target_type = 'comment' and comment_id = p_id));
  if v_case is not null then
    update public.reports set status = 'dismissed' where case_id = v_case and status = 'resolved';
    update public.moderation_case_reasons set verdict = 'absolved', decided_by = auth.uid(), decided_at = now()
     where case_id = v_case and verdict = 'confirmed';
    update public.moderation_cases set outcome = 'absolved', updated_at = now() where id = v_case;
  end if;
  perform public.log_moderation('restore', null, p_target_type, v_item, case when p_target_type = 'comment' then p_id end,
                                v_title, v_author, null, nullif(trim(coalesce(p_note, '')), ''));
end $$;

-- ========== 3 e 4. Quando a punição de um conteúdo muda ==========
create function public.moderation_item_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Ficou fora do ar: o aviso de "nova publicação" deixa de fazer sentido.
  if (new.removed_at is not null and old.removed_at is null)
     or (new.suspended_at is not null and old.suspended_at is null) then
    delete from public.notifications where type = 'new_post' and item_id = new.id;
  end if;
  -- Voltou ao ar: apelo pendente da publicação se fecha como aceito.
  if new.removed_at is null and new.suspended_at is null
     and (old.removed_at is not null or old.suspended_at is not null) then
    update public.appeals
       set status = 'accepted', reply = 'A decisão foi desfeita pela moderação.',
           decided_by = auth.uid(), decided_at = now()
     where target_type = 'item' and item_id = new.id and status = 'pending';
  end if;
  return null;
end $$;
revoke execute on function public.moderation_item_changed() from public, anon, authenticated;
create trigger items_moderation_changed after update of removed_at, suspended_at on public.items
  for each row execute function public.moderation_item_changed();

create function public.moderation_comment_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.removed_at is null and old.removed_at is not null then
    update public.appeals
       set status = 'accepted', reply = 'A decisão foi desfeita pela moderação.',
           decided_by = auth.uid(), decided_at = now()
     where target_type = 'comment' and comment_id = new.id and status = 'pending';
  end if;
  return null;
end $$;
revoke execute on function public.moderation_comment_changed() from public, anon, authenticated;
create trigger comments_moderation_changed after update of removed_at on public.comments
  for each row execute function public.moderation_comment_changed();

create function public.sanction_lifted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.lifted_at is not null and old.lifted_at is null then
    update public.appeals
       set status = 'accepted',
           reply = case when new.lift_note = 'Substituída por uma nova punição.'
                        then 'A punição foi substituída por outra; se quiser, apele da nova.'
                        else 'A punição foi retirada pela moderação.' end,
           decided_by = auth.uid(), decided_at = now()
     where target_type = 'sanction' and sanction_id = new.id and status = 'pending';
  end if;
  return null;
end $$;
revoke execute on function public.sanction_lifted() from public, anon, authenticated;
create trigger account_sanctions_lifted after update of lifted_at on public.account_sanctions
  for each row execute function public.sanction_lifted();

-- Apelos já pendentes de decisões que foram desfeitas.
update public.appeals a set status = 'accepted', reply = 'A decisão foi desfeita pela moderação.', decided_at = now()
 where a.status = 'pending' and (
   (a.target_type = 'item' and not exists (select 1 from public.items x
      where x.id = a.item_id and (x.removed_at is not null or x.suspended_at is not null)))
   or (a.target_type = 'comment' and not exists (select 1 from public.comments x
      where x.id = a.comment_id and x.removed_at is not null))
   or (a.target_type = 'sanction' and exists (select 1 from public.account_sanctions x
      where x.id = a.sanction_id and x.lifted_at is not null)));

-- Avisos de nova publicação de posts que já estão fora do ar.
delete from public.notifications n using public.items i
 where n.type = 'new_post' and n.item_id = i.id and (i.removed_at is not null or i.suspended_at is not null);

-- ========== 5. "Novo apelo" segue a preferência de moderação ==========
create or replace function public.submit_appeal(p_target_type text, p_id uuid, p_message text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_msg text := trim(coalesce(p_message, ''));
  v_item uuid;
  v_comment uuid;
  v_sanction uuid;
  v_decision text;
  v_at timestamptz;
  v_reasons text[] := '{}';
  v_note text;
  v_ends timestamptz;
  v_title text;
  v_test boolean := false;
  v_id uuid;
  v_label text;
begin
  if v_me is null then raise exception 'Entre na sua conta para apelar.' using errcode = '42501'; end if;
  if char_length(v_msg) < 10 then raise exception 'Explique o apelo (pelo menos 10 caracteres).' using errcode = '22023'; end if;
  if char_length(v_msg) > 2000 then raise exception 'O apelo pode ter no máximo 2000 caracteres.' using errcode = '22023'; end if;

  if p_target_type = 'item' then
    select i.id, i.title, i.is_test,
           case when i.removed_at is not null then 'removed' else 'suspended' end,
           coalesce(i.removed_at, i.suspended_at),
           case when i.removed_at is not null then coalesce(i.removal_reasons, '{}') else '{}' end,
           case when i.removed_at is not null then i.removal_note else i.suspension_reason end
      into v_item, v_title, v_test, v_decision, v_at, v_reasons, v_note
      from public.items i
     where i.id = p_id and i.author_id = v_me and (i.removed_at is not null or i.suspended_at is not null);
    if not found then raise exception 'Esta publicação não está punida pela moderação.' using errcode = 'P0002'; end if;
  elsif p_target_type = 'comment' then
    select c.item_id, c.id, i.title, i.is_test, 'removed', c.removed_at, coalesce(c.removal_reasons, '{}'), c.removal_note
      into v_item, v_comment, v_title, v_test, v_decision, v_at, v_reasons, v_note
      from public.comments c join public.items i on i.id = c.item_id
     where c.id = p_id and c.author_id = v_me and c.removed_at is not null;
    if not found then raise exception 'Este comentário não foi removido pela moderação.' using errcode = 'P0002'; end if;
  elsif p_target_type = 'sanction' then
    select s.id, s.kind, s.starts_at, s.reasons, s.note, s.ends_at, s.target_title
      into v_sanction, v_decision, v_at, v_reasons, v_note, v_ends, v_title
      from public.account_sanctions s
     where s.id = p_id and s.user_id = v_me and s.lifted_at is null and (s.kind = 'ban' or s.ends_at > now());
    if not found then raise exception 'Esta punição já não está valendo.' using errcode = 'P0002'; end if;
  else
    raise exception 'Tipo de apelo inválido.' using errcode = '22023';
  end if;

  begin
    insert into public.appeals (user_id, target_type, item_id, comment_id, sanction_id, decision, decision_at,
                                decision_reasons, decision_note, decision_ends_at, target_title, message)
    values (v_me, p_target_type, v_item, v_comment, v_sanction, v_decision, v_at,
            v_reasons, v_note, v_ends, v_title, v_msg)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Você já apelou desta decisão.' using errcode = '23505';
  end;

  v_label := case v_decision
    when 'removed' then case when p_target_type = 'comment' then 'remoção de comentário' else 'remoção de publicação' end
    when 'suspended' then 'suspensão de publicação'
    when 'suspension' then 'suspensão da conta'
    else 'banimento' end;

  -- Avisa os admins (cada um conforme a preferência de avisos de moderação, a mesma das denúncias).
  insert into public.notifications (user_id, type, item_id, comment_id, title, body, actor_id, is_test)
  select p.id, 'moderation', v_item, v_comment, 'Novo apelo',
         left(coalesce((select display_name from public.profiles where id = v_me), 'Alguém')
              || ' apelou da ' || v_label || coalesce(': “' || v_title || '”', '') || '.', 1000),
         v_me, coalesce(v_test, false)
    from public.profiles p
   where p.is_admin and p.id <> v_me and public.wants_notification(p.id, 'report');

  insert into public.moderation_log (admin_id, action, target_type, item_id, comment_id, target_title, target_user_id, reasons, note, ends_at, appeal_id)
  values (null, 'appeal', case when p_target_type = 'sanction' then null else p_target_type end,
          v_item, v_comment, v_title, v_me, v_reasons, left(v_msg, 1000), v_ends, v_id);
  return v_id;
end $$;
