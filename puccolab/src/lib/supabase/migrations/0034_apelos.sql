-- 0034: apelos (etapa 3 da moderação). Rode depois da 0033.
--
-- Quem foi punido pela moderação pode pedir que a decisão seja revista, UMA vez por decisão:
--   • publicação removida ou suspensa;
--   • comentário removido;
--   • suspensão ou banimento da conta (mesmo banida, a pessoa consegue apelar).
-- O apelo guarda uma cópia da decisão (motivos, justificativa, prazo), para o admin julgar o
-- que foi decidido mesmo que algo mude depois.
-- No painel (aba Apelos), um admin:
--   • aceita → a decisão é desfeita: o conteúdo volta (admin_restore_content / admin_unsuspend_item)
--     ou a punição da conta sai (admin_lift_sanction). Numa remoção que veio de um caso, os
--     motivos confirmados viram absolvidos e as denúncias deles, improcedentes (a remoção foi
--     revertida; isso tira o -20 dos pontos de honra e conta na taxa de acerto de quem denunciou);
--   • nega → com resposta obrigatória; a decisão continua. No banimento, a conta fica
--     "banida definitivamente".
-- A pessoa recebe UM aviso com o resultado e a resposta (o aviso automático da restauração
-- é trocado por ele). Os admins recebem um aviso quando chega um apelo. Tudo vai para o
-- histórico (appeal, appeal_accept, appeal_deny), além do que a própria ação já registra.
-- Os avisos usam o tipo "moderation" que já existe: a regra dos tipos de notificação não muda.

create table public.appeals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('item', 'comment', 'sanction')),
  item_id uuid references public.items(id) on delete cascade,          -- publicação (ou a do comentário)
  comment_id uuid references public.comments(id) on delete cascade,
  sanction_id uuid references public.account_sanctions(id) on delete cascade,
  -- Qual decisão: removed / suspended (conteúdo) ou suspension / ban (conta), e quando foi tomada.
  decision text not null check (decision in ('removed', 'suspended', 'suspension', 'ban')),
  decision_at timestamptz not null,
  decision_reasons text[] not null default '{}',
  decision_note text,
  decision_ends_at timestamptz,
  target_title text,
  message text not null check (char_length(message) between 10 and 2000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'denied')),
  reply text check (reply is null or char_length(reply) <= 1000),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (target_type <> 'item' or (item_id is not null and comment_id is null and sanction_id is null)),
  check (target_type <> 'comment' or (comment_id is not null and item_id is not null and sanction_id is null)),
  check (target_type <> 'sanction' or (sanction_id is not null and item_id is null and comment_id is null))
);
-- Um apelo por decisão.
create unique index appeals_once on public.appeals
  (user_id, target_type, coalesce(comment_id, sanction_id, item_id), decision, decision_at);
create index appeals_status_idx on public.appeals (status, created_at desc);
create index appeals_item_idx on public.appeals (item_id);
create index appeals_comment_idx on public.appeals (comment_id);
create index appeals_sanction_idx on public.appeals (sanction_id);
create index appeals_decided_by_idx on public.appeals (decided_by);

alter table public.appeals enable row level security;
create policy "ver meus apelos" on public.appeals for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
revoke all on public.appeals from anon, authenticated;
grant select on public.appeals to authenticated;

-- O histórico ganha o apelo de que a ação veio.
alter table public.moderation_log add column appeal_id uuid references public.appeals(id) on delete set null;
create index moderation_log_appeal_idx on public.moderation_log (appeal_id);

-- ========== Fazer apelo (o próprio punido) ==========
-- p_target_type: item | comment | sanction; p_id: o id do conteúdo ou da punição.
create function public.submit_appeal(p_target_type text, p_id uuid, p_message text) returns uuid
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

  -- Avisa os admins (cada um conforme a preferência de avisos da plataforma).
  insert into public.notifications (user_id, type, item_id, comment_id, title, body, actor_id, is_test)
  select p.id, 'moderation', v_item, v_comment, 'Novo apelo',
         left(coalesce((select display_name from public.profiles where id = v_me), 'Alguém')
              || ' apelou da ' || v_label || coalesce(': “' || v_title || '”', '') || '.', 1000),
         v_me, coalesce(v_test, false)
    from public.profiles p
   where p.is_admin and p.id <> v_me and public.wants_notification(p.id, 'moderation');

  insert into public.moderation_log (admin_id, action, target_type, item_id, comment_id, target_title, target_user_id, reasons, note, ends_at, appeal_id)
  values (null, 'appeal', case when p_target_type = 'sanction' then null else p_target_type end,
          v_item, v_comment, v_title, v_me, v_reasons, left(v_msg, 1000), v_ends, v_id);
  return v_id;
end $$;
revoke execute on function public.submit_appeal(text, uuid, text) from public, anon;
grant execute on function public.submit_appeal(text, uuid, text) to authenticated;

-- ========== Decidir (só admins) ==========
create function public.admin_decide_appeal(p_appeal uuid, p_accept boolean, p_reply text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.appeals;
  v_reply text := nullif(trim(coalesce(p_reply, '')), '');
  v_case uuid;
  v_test boolean := false;
  v_title text;
  v_body text;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  if not p_accept and v_reply is null then
    raise exception 'Escreva a resposta para quem apelou.' using errcode = '22023';
  end if;
  select * into a from public.appeals where id = p_appeal for update;
  if not found then raise exception 'Apelo não encontrado.' using errcode = 'P0002'; end if;
  if a.status <> 'pending' then raise exception 'Este apelo já foi decidido.' using errcode = 'P0001'; end if;
  if a.item_id is not null then select is_test into v_test from public.items where id = a.item_id; end if;

  if p_accept then
    -- Desfaz a decisão, se ela ainda vale (outro admin pode já ter desfeito).
    if a.target_type = 'item' then
      if exists (select 1 from public.items where id = a.item_id and removed_at is not null) then
        perform public.admin_restore_content('item', a.item_id, v_reply);
      end if;
      if exists (select 1 from public.items where id = a.item_id and suspended_at is not null) then
        perform public.admin_unsuspend_item(a.item_id);
      end if;
      select id into v_case from public.moderation_cases where target_type = 'item' and item_id = a.item_id;
    elsif a.target_type = 'comment' then
      if exists (select 1 from public.comments where id = a.comment_id and removed_at is not null) then
        perform public.admin_restore_content('comment', a.comment_id, v_reply);
      end if;
      select id into v_case from public.moderation_cases where target_type = 'comment' and comment_id = a.comment_id;
    else
      if exists (select 1 from public.account_sanctions
                  where id = a.sanction_id and lifted_at is null and (kind = 'ban' or ends_at > now())) then
        perform public.admin_lift_sanction(a.sanction_id, coalesce(v_reply, 'Apelo aceito.'));
      end if;
    end if;

    -- Remoção que veio de um caso: a decisão foi revertida, então os motivos confirmados
    -- viram absolvidos e as denúncias deles, improcedentes.
    if v_case is not null and a.decision = 'removed' then
      update public.reports set status = 'dismissed'
       where case_id = v_case and status = 'resolved';
      update public.moderation_case_reasons set verdict = 'absolved', decided_by = auth.uid(), decided_at = now()
       where case_id = v_case and verdict = 'confirmed';
      update public.moderation_cases set outcome = 'absolved', updated_at = now() where id = v_case;
    end if;

    -- Um aviso só: tira o automático da restauração / retirada desta mesma ação.
    delete from public.notifications
     where user_id = a.user_id and type = 'moderation' and created_at = now();
  end if;

  update public.appeals
     set status = case when p_accept then 'accepted' else 'denied' end,
         reply = left(v_reply, 1000), decided_by = auth.uid(), decided_at = now()
   where id = a.id;

  v_title := case when p_accept then 'Seu apelo foi aceito' else 'Seu apelo foi negado' end;
  v_body := case
    when p_accept and a.target_type = 'sanction' then
      'Sua conta voltou ao normal: você já pode publicar, comentar, votar e denunciar.'
    when p_accept then
      '“' || coalesce(a.target_title, 'Publicação') || '” voltou a aparecer para todos.'
    when a.decision = 'ban' then
      'O banimento foi mantido: a conta está banida definitivamente. Você ainda pode ver e baixar o material da plataforma.'
    when a.decision = 'suspension' then
      'A suspensão foi mantida até o fim do prazo.'
    else
      'A decisão sobre “' || coalesce(a.target_title, 'a publicação') || '” foi mantida.'
  end || coalesce(' Resposta da moderação: ' || v_reply, '');
  insert into public.notifications (user_id, type, item_id, comment_id, title, body, actor_id, is_test)
  values (a.user_id, 'moderation', a.item_id, a.comment_id, v_title, left(v_body, 1000), auth.uid(), coalesce(v_test, false));

  insert into public.moderation_log (admin_id, action, case_id, target_type, item_id, comment_id, target_title, target_user_id, reasons, note, ends_at, appeal_id)
  values (auth.uid(), case when p_accept then 'appeal_accept' else 'appeal_deny' end, v_case,
          case when a.target_type = 'sanction' then null else a.target_type end,
          a.item_id, a.comment_id, a.target_title, a.user_id, a.decision_reasons, v_reply, a.decision_ends_at, a.id);
end $$;
revoke execute on function public.admin_decide_appeal(uuid, boolean, text) from public, anon;
grant execute on function public.admin_decide_appeal(uuid, boolean, text) to authenticated;

-- ========== Fila de apelos (só admins) ==========
-- p_filter: pending, decided, all.
create function public.admin_appeal_queue(p_filter text default 'pending') returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return coalesce((
    select json_agg(row_to_json(q) order by q.sort_pending desc, q.created_at desc)
      from (
        select a.id, a.target_type, a.decision, a.decision_at, a.decision_reasons, a.decision_note,
               a.decision_ends_at, a.target_title, a.message, a.status, a.reply, a.created_at, a.decided_at,
               a.user_id, u.display_name as user_name, public.account_restriction(a.user_id) as user_restriction,
               a.item_id, i.kind as item_kind, a.comment_id, c.body as comment_body, a.sanction_id,
               d.display_name as decided_by_name,
               case a.target_type
                 when 'item' then exists (select 1 from public.items x where x.id = a.item_id
                                           and (x.removed_at is not null or x.suspended_at is not null))
                 when 'comment' then exists (select 1 from public.comments x where x.id = a.comment_id and x.removed_at is not null)
                 else exists (select 1 from public.account_sanctions x where x.id = a.sanction_id
                               and x.lifted_at is null and (x.kind = 'ban' or x.ends_at > now()))
               end as still_active,
               (a.status = 'pending') as sort_pending
          from public.appeals a
          left join public.profiles u on u.id = a.user_id
          left join public.profiles d on d.id = a.decided_by
          left join public.items i on i.id = a.item_id
          left join public.comments c on c.id = a.comment_id
         where case p_filter when 'pending' then a.status = 'pending'
                             when 'decided' then a.status <> 'pending'
                             else true end
         order by a.created_at desc
         limit 200
      ) q
  ), '[]'::json);
end $$;
revoke execute on function public.admin_appeal_queue(text) from public, anon;
grant execute on function public.admin_appeal_queue(text) to authenticated;

-- ========== Situação da conta com o apelo ==========
-- Igual à da 0031, mais o apelo desta punição (se houver): pending / accepted / denied + resposta.
create or replace function public.my_account_status() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
           'id', s.id, 'kind', s.kind, 'reasons', s.reasons, 'note', s.note,
           'starts_at', s.starts_at, 'ends_at', s.ends_at, 'target_title', s.target_title,
           'appeal', (select json_build_object('id', a.id, 'status', a.status, 'reply', a.reply,
                                               'created_at', a.created_at, 'decided_at', a.decided_at)
                        from public.appeals a
                       where a.sanction_id = s.id and a.user_id = s.user_id
                       order by a.created_at desc limit 1))
    from public.account_sanctions s
   where s.user_id = auth.uid() and s.lifted_at is null
     and (s.kind = 'ban' or s.ends_at > now())
   order by s.kind = 'ban' desc, s.ends_at desc nulls first
   limit 1;
$$;

-- ========== Visão geral: apelos esperando ==========
create or replace function public.admin_overview() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return json_build_object(
    'users', (select count(*) from public.profiles),
    'admins', (select count(*) from public.profiles where is_admin),
    'posts', (select count(*) from public.items where kind = 'post' and not is_test),
    'materials', (select count(*) from public.items where kind = 'material' and not is_test),
    'comments', (select count(*) from public.comments c join public.items i on i.id = c.item_id where not i.is_test),
    'open_reports', (select count(*) from public.moderation_cases where status in ('open', 'reviewing')),
    'cases_open', (select count(*) from public.moderation_cases where status = 'open'),
    'cases_reviewing', (select count(*) from public.moderation_cases where status = 'reviewing'),
    'blocked', (select count(*) from public.items where scan_status = 'blocked' and not is_test),
    'scanning', (select count(*) from public.items where scan_status = 'pending' and not is_test),
    'suspended', (select count(*) from public.items where suspended_at is not null and not is_test),
    'removed', (select count(*) from public.items where removed_at is not null and not is_test),
    'test_items', (select count(*) from public.items where is_test),
    'users_suspended', (select count(distinct user_id) from public.account_sanctions
                         where kind = 'suspension' and lifted_at is null and ends_at > now()),
    'users_banned', (select count(distinct user_id) from public.account_sanctions where kind = 'ban' and lifted_at is null),
    'appeals_pending', (select count(*) from public.appeals where status = 'pending')
  );
end $$;
