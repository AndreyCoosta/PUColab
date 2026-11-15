-- 0030: moderação em casos (etapa 1 de 3). Rode depois da 0029.
--
-- Cada post/material ou comentário denunciado vira um CASO, com as denúncias agrupadas por
-- motivo. Um admin "assume a análise" (os outros veem quem). Para cada motivo, o admin:
--   • absolve → o motivo fica encerrado e não pode mais ser usado contra aquele conteúdo;
--   • confirma (aplicar punição) → com justificativa obrigatória; o conteúdo é ESCONDIDO
--     (remoção suave: some para todos, menos o autor e os admins) e o autor é avisado.
-- Absolver só alguns motivos mantém o caso em análise para os outros.
-- Tudo vai para o histórico de moderação (moderation_log).
-- Status das denúncias: pending (aberta), resolved (motivo confirmado), dismissed (motivo
-- absolvido), moot (caso encerrado por outro motivo, sem decisão sobre este) — base da taxa de
-- acerto de quem denuncia (etapa 2).

-- ========== Remoção suave (esconder) ==========
alter table public.items
  add column removed_at timestamptz,
  add column removed_by uuid references public.profiles(id) on delete set null,
  add column removal_reasons text[],
  add column removal_note text check (removal_note is null or char_length(removal_note) <= 1000);
create index items_removed_by_idx on public.items (removed_by);

alter table public.comments
  add column removed_at timestamptz,
  add column removed_by uuid references public.profiles(id) on delete set null,
  add column removal_reasons text[],
  add column removal_note text check (removal_note is null or char_length(removal_note) <= 1000);
create index comments_removed_by_idx on public.comments (removed_by);

-- Público: aprovado, não é teste, não está suspenso nem removido. O autor sempre vê o seu.
alter policy "ler items" on public.items
  using ((scan_status = 'clean' and not is_test and suspended_at is null and removed_at is null)
         or author_id = (select auth.uid()));
alter policy "admins leem testes e suspensos" on public.items
  using ((is_test or suspended_at is not null or removed_at is not null) and (select public.is_admin()));

-- Comentário removido: só o autor e os admins veem (sempre em publicação visível).
alter policy "ler comments" on public.comments
  using (removed_at is null and exists (select 1 from public.items i where i.id = comments.item_id));
create policy "autor le comment removido" on public.comments for select to authenticated
  using (removed_at is not null and author_id = (select auth.uid())
         and exists (select 1 from public.items i where i.id = comments.item_id));
create policy "admins leem comments removidos" on public.comments for select to authenticated
  using (removed_at is not null and (select public.is_admin())
         and exists (select 1 from public.items i where i.id = comments.item_id));

create or replace function public.increment_downloads(item uuid) returns void
language sql security definer set search_path = '' as $$
  update public.items set downloads = downloads + 1
   where id = item and kind = 'material' and scan_status = 'clean' and not is_test
     and suspended_at is null and removed_at is null;
$$;
revoke execute on function public.increment_downloads(uuid) from public, anon, authenticated;
grant execute on function public.increment_downloads(uuid) to service_role;

-- Nome legível de cada motivo (mesma lista de src/lib/reports.ts), para os avisos ao autor.
create function public.reason_label(code text) returns text
language sql immutable set search_path = '' as $$
  select case code
    when 'spam' then 'Spam ou propaganda'
    when 'assedio' then 'Assédio ou bullying'
    when 'odio' then 'Discurso de ódio'
    when 'violencia' then 'Violência ou ameaça'
    when 'sexual' then 'Conteúdo sexual ou impróprio'
    when 'autolesao' then 'Suicídio ou automutilação'
    when 'desinformacao' then 'Informação falsa'
    when 'direitos_autorais' then 'Plágio ou direitos autorais'
    when 'fraude_academica' then 'Fraude acadêmica'
    when 'dados_pessoais' then 'Exposição de dados pessoais'
    else 'Outro motivo' end;
$$;

-- ========== Casos ==========
create table public.moderation_cases (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('item', 'comment')),
  item_id uuid references public.items(id) on delete set null,       -- post (ou o post do comentário)
  comment_id uuid references public.comments(id) on delete set null,
  target_author_id uuid references public.profiles(id) on delete set null,
  title text,                                                        -- cópia mais recente
  body text,
  status text not null default 'open' check (status in ('open', 'reviewing', 'closed')),
  outcome text check (outcome in ('absolved', 'punished')),
  assigned_to uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index moderation_cases_item_once on public.moderation_cases (item_id) where target_type = 'item';
create unique index moderation_cases_comment_once on public.moderation_cases (comment_id) where target_type = 'comment';
create index moderation_cases_status_idx on public.moderation_cases (status, updated_at desc);
create index moderation_cases_assigned_to_idx on public.moderation_cases (assigned_to);
create index moderation_cases_target_author_idx on public.moderation_cases (target_author_id);

create table public.moderation_case_reasons (
  case_id uuid not null references public.moderation_cases(id) on delete cascade,
  reason text not null,
  verdict text not null default 'pending' check (verdict in ('pending', 'absolved', 'confirmed', 'moot')),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  primary key (case_id, reason)
);
create index moderation_case_reasons_decided_by_idx on public.moderation_case_reasons (decided_by);

alter table public.reports add column case_id uuid references public.moderation_cases(id) on delete set null;
create index reports_case_id_idx on public.reports (case_id);
alter table public.reports drop constraint reports_status_check;
alter table public.reports add constraint reports_status_check
  check (status in ('pending', 'reviewing', 'resolved', 'dismissed', 'moot'));

-- Histórico de moderação: só admins leem; só as funções do banco (e o servidor) escrevem.
create table public.moderation_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  action text not null,       -- assign, release, absolve, punish, suspend, unsuspend, restore, delete
  case_id uuid references public.moderation_cases(id) on delete set null,
  target_type text,           -- item | comment
  item_id uuid,               -- sem FK: o registro continua mesmo se o conteúdo for apagado
  comment_id uuid,
  target_title text,
  target_user_id uuid references public.profiles(id) on delete set null,
  reasons text[],
  note text,
  created_at timestamptz not null default now()
);
create index moderation_log_created_idx on public.moderation_log (created_at desc);
create index moderation_log_admin_idx on public.moderation_log (admin_id);
create index moderation_log_case_idx on public.moderation_log (case_id);
create index moderation_log_target_user_idx on public.moderation_log (target_user_id);

alter table public.moderation_cases enable row level security;
alter table public.moderation_case_reasons enable row level security;
alter table public.moderation_log enable row level security;
create policy "admins leem casos" on public.moderation_cases for select to authenticated using ((select public.is_admin()));
create policy "admins leem motivos" on public.moderation_case_reasons for select to authenticated using ((select public.is_admin()));
create policy "admins leem historico" on public.moderation_log for select to authenticated using ((select public.is_admin()));
revoke all on public.moderation_cases, public.moderation_case_reasons, public.moderation_log from anon, authenticated;
grant select on public.moderation_cases, public.moderation_case_reasons, public.moderation_log to authenticated;

create function public.log_moderation(
  p_action text, p_case uuid, p_target_type text, p_item uuid, p_comment uuid,
  p_title text, p_user uuid, p_reasons text[], p_note text
) returns void
language sql security definer set search_path = '' as $$
  insert into public.moderation_log (admin_id, action, case_id, target_type, item_id, comment_id, target_title, target_user_id, reasons, note)
  values (auth.uid(), p_action, p_case, p_target_type, p_item, p_comment, p_title, p_user, p_reasons, p_note);
$$;
revoke execute on function public.log_moderation(text, uuid, text, uuid, uuid, text, uuid, text[], text) from public, anon, authenticated;

-- ========== Cada denúncia entra no caso do conteúdo ==========
-- Roda depois de prepare_report (0013), que já preencheu alvo, autor e cópia.
-- Motivo já absolvido para este conteúdo: a denúncia é recusada.
create function public.attach_report_to_case() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_case uuid;
  v_verdict text;
begin
  if new.target_type = 'item' then
    select id into v_case from public.moderation_cases where target_type = 'item' and item_id = new.item_id;
  else
    select id into v_case from public.moderation_cases where target_type = 'comment' and comment_id = new.comment_id;
  end if;

  if v_case is not null then
    select verdict into v_verdict from public.moderation_case_reasons where case_id = v_case and reason = new.reason;
    if v_verdict = 'absolved' then
      raise exception 'Este motivo já foi analisado pela moderação para este conteúdo.' using errcode = 'P0003';
    end if;
    update public.moderation_cases
       set title = new.snapshot_title, body = new.snapshot_body, updated_at = now(),
           status = case when status = 'closed' then 'open' else status end,
           outcome = case when status = 'closed' then null else outcome end,
           closed_at = case when status = 'closed' then null else closed_at end
     where id = v_case;
  else
    insert into public.moderation_cases (target_type, item_id, comment_id, target_author_id, title, body)
    values (new.target_type, new.item_id, new.comment_id, new.target_author_id, new.snapshot_title, new.snapshot_body)
    returning id into v_case;
  end if;

  -- Motivo novo entra pendente; um motivo que tinha ficado "sem decisão" volta a ficar pendente.
  insert into public.moderation_case_reasons as cr (case_id, reason) values (v_case, new.reason)
  on conflict (case_id, reason) do update
    set verdict = case when cr.verdict = 'moot' then 'pending' else cr.verdict end;
  new.case_id := v_case;
  return new;
end $$;
create trigger reports_zz_case before insert on public.reports
  for each row execute function public.attach_report_to_case();
revoke execute on function public.attach_report_to_case() from public, anon, authenticated;

-- Motivos que não podem mais ser usados contra um conteúdo (a janela de denúncia desativa).
create function public.report_absolved_reasons(p_target_type text, p_id uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(r.reason), '{}')
    from public.moderation_cases c
    join public.moderation_case_reasons r on r.case_id = c.id and r.verdict = 'absolved'
   where c.target_type = p_target_type
     and (case when p_target_type = 'item' then c.item_id else c.comment_id end) = p_id;
$$;
revoke execute on function public.report_absolved_reasons(text, uuid) from public, anon;
grant execute on function public.report_absolved_reasons(text, uuid) to authenticated;

-- ========== Casos das denúncias que já existiam ==========
insert into public.moderation_cases (target_type, item_id, comment_id, target_author_id, title, body, status, created_at, updated_at, closed_at)
select r.target_type, (array_agg(r.item_id))[1], (array_agg(r.comment_id))[1], (array_agg(r.target_author_id))[1],
       (array_agg(r.snapshot_title order by r.created_at desc))[1], (array_agg(r.snapshot_body order by r.created_at desc))[1],
       case when bool_or(r.status in ('pending', 'reviewing')) then 'open' else 'closed' end,
       min(r.created_at), max(r.created_at),
       case when bool_or(r.status in ('pending', 'reviewing')) then null else max(r.created_at) end
  from public.reports r
 where (r.target_type = 'item' and r.item_id is not null) or (r.target_type = 'comment' and r.comment_id is not null)
 group by r.target_type, case when r.target_type = 'item' then r.item_id else r.comment_id end;

update public.reports r set case_id = c.id
  from public.moderation_cases c
 where r.case_id is null and c.target_type = r.target_type
   and (case when r.target_type = 'item' then c.item_id = r.item_id else c.comment_id = r.comment_id end);

update public.reports set status = 'pending' where status = 'reviewing';

insert into public.moderation_case_reasons (case_id, reason, verdict)
select r.case_id, r.reason, case when bool_or(r.status = 'pending') then 'pending' else 'moot' end
  from public.reports r
 where r.case_id is not null
 group by r.case_id, r.reason;

-- ========== Ações do painel (só admins) ==========

-- Quem pode agir num caso: quem está com ele, ou qualquer admin se ninguém assumiu
-- (nesse caso a ação já assume). Assumir o de outra pessoa pede p_force.
create function public.case_take(p_case uuid, p_force boolean) returns public.moderation_cases
language plpgsql security definer set search_path = '' as $$
declare
  c public.moderation_cases;
  who text;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  select * into c from public.moderation_cases where id = p_case for update;
  if not found then raise exception 'Caso não encontrado.' using errcode = 'P0002'; end if;
  if c.status = 'closed' then raise exception 'Este caso já foi encerrado.' using errcode = 'P0001'; end if;
  if c.assigned_to is not null and c.assigned_to <> auth.uid() and not p_force then
    select display_name into who from public.profiles where id = c.assigned_to;
    raise exception 'Este caso está em análise por %.', coalesce(who, 'outro admin') using errcode = 'P0004';
  end if;
  if c.assigned_to is distinct from auth.uid() then
    update public.moderation_cases
       set assigned_to = auth.uid(), assigned_at = now(), status = 'reviewing', updated_at = now()
     where id = p_case
    returning * into c;
    perform public.log_moderation('assign', c.id, c.target_type, c.item_id, c.comment_id, c.title, c.target_author_id, null, null);
  end if;
  return c;
end $$;
revoke execute on function public.case_take(uuid, boolean) from public, anon, authenticated;

create function public.admin_case_assign(p_case uuid, p_force boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.case_take(p_case, p_force);
end $$;

-- Larga o caso (volta para "aberto", sem responsável).
create function public.admin_case_release(p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.moderation_cases;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  update public.moderation_cases
     set assigned_to = null, assigned_at = null, status = 'open', updated_at = now()
   where id = p_case and status = 'reviewing'
  returning * into c;
  if not found then raise exception 'Caso não está em análise.' using errcode = 'P0002'; end if;
  perform public.log_moderation('release', c.id, c.target_type, c.item_id, c.comment_id, c.title, c.target_author_id, null, null);
end $$;

-- Fecha o caso se não sobrou motivo pendente. Se tudo foi absolvido e o post estava suspenso
-- durante a análise, ele volta ao ar (e o autor é avisado).
create function public.case_close_if_done(p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.moderation_cases;
  any_confirmed boolean;
  v_author uuid;
  v_title text;
  v_test boolean;
begin
  if exists (select 1 from public.moderation_case_reasons where case_id = p_case and verdict = 'pending') then
    return;
  end if;
  select bool_or(verdict = 'confirmed') into any_confirmed from public.moderation_case_reasons where case_id = p_case;
  update public.moderation_cases
     set status = 'closed', outcome = case when any_confirmed then 'punished' else 'absolved' end,
         closed_at = now(), updated_at = now()
   where id = p_case
  returning * into c;
  if not any_confirmed and c.target_type = 'item' then
    update public.items set suspended_at = null, suspended_by = null, suspension_reason = null
     where id = c.item_id and suspended_at is not null
    returning author_id, title, is_test into v_author, v_title, v_test;
    if found then
      insert into public.notifications (user_id, type, item_id, title, body, is_test)
      values (v_author, 'moderation', c.item_id, 'Sua publicação foi reativada',
              '“' || v_title || '” foi analisada pela moderação e voltou a aparecer para todos.', v_test);
      perform public.log_moderation('unsuspend', c.id, 'item', c.item_id, null, c.title, c.target_author_id, null, 'Caso absolvido');
    end if;
  end if;
end $$;
revoke execute on function public.case_close_if_done(uuid) from public, anon, authenticated;

-- Absolve os motivos escolhidos. Os outros continuam pendentes (caso segue em análise).
create function public.admin_case_absolve(p_case uuid, p_reasons text[], p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.moderation_cases;
  n int;
begin
  c := public.case_take(p_case, false);
  update public.moderation_case_reasons
     set verdict = 'absolved', decided_by = auth.uid(), decided_at = now()
   where case_id = p_case and reason = any (p_reasons) and verdict = 'pending';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Escolha pelo menos um motivo pendente.' using errcode = '22023'; end if;
  update public.reports set status = 'dismissed', reviewed_by = auth.uid(), reviewed_at = now()
   where case_id = p_case and reason = any (p_reasons) and status = 'pending';
  perform public.log_moderation('absolve', c.id, c.target_type, c.item_id, c.comment_id, c.title, c.target_author_id,
                                p_reasons, nullif(trim(coalesce(p_note, '')), ''));
  perform public.case_close_if_done(p_case);
end $$;

-- Confirma os motivos escolhidos e esconde o conteúdo. Justificativa obrigatória.
-- Motivos que ficaram sem decisão viram "moot" (o caso se encerra).
create function public.admin_case_punish(p_case uuid, p_reasons text[], p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.moderation_cases;
  v_note text := trim(coalesce(p_note, ''));
  n int;
  labels text;
  v_author uuid;
  v_title text;
  v_test boolean;
  v_item uuid;
begin
  if char_length(v_note) < 5 then raise exception 'Escreva a justificativa (pelo menos 5 caracteres).' using errcode = '22023'; end if;
  if char_length(v_note) > 1000 then raise exception 'Justificativa de até 1000 caracteres.' using errcode = '22023'; end if;
  c := public.case_take(p_case, false);
  update public.moderation_case_reasons
     set verdict = 'confirmed', decided_by = auth.uid(), decided_at = now()
   where case_id = p_case and reason = any (p_reasons) and verdict = 'pending';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Escolha pelo menos um motivo pendente.' using errcode = '22023'; end if;
  update public.reports set status = 'resolved', reviewed_by = auth.uid(), reviewed_at = now()
   where case_id = p_case and reason = any (p_reasons) and status = 'pending';
  update public.moderation_case_reasons set verdict = 'moot', decided_by = auth.uid(), decided_at = now()
   where case_id = p_case and verdict = 'pending';
  update public.reports set status = 'moot', reviewed_by = auth.uid(), reviewed_at = now()
   where case_id = p_case and status = 'pending';

  select string_agg(public.reason_label(r), ', ') into labels from unnest(p_reasons) r;
  if c.target_type = 'item' then
    update public.items
       set removed_at = now(), removed_by = auth.uid(), removal_reasons = p_reasons, removal_note = v_note
     where id = c.item_id and removed_at is null
    returning author_id, title, is_test into v_author, v_title, v_test;
    if found then
      insert into public.notifications (user_id, type, item_id, title, body, is_test)
      values (v_author, 'moderation', c.item_id, 'Sua publicação foi removida pela moderação',
              left('“' || v_title || '” — Motivos: ' || labels || '. Justificativa: ' || v_note, 1000), v_test);
    end if;
  else
    update public.comments
       set removed_at = now(), removed_by = auth.uid(), removal_reasons = p_reasons, removal_note = v_note
     where id = c.comment_id and removed_at is null
    returning author_id, item_id into v_author, v_item;
    if found then
      select title, is_test into v_title, v_test from public.items where id = v_item;
      insert into public.notifications (user_id, type, item_id, comment_id, title, body, is_test)
      values (v_author, 'moderation', v_item, c.comment_id, 'Seu comentário foi removido pela moderação',
              left('Em “' || coalesce(v_title, 'uma publicação') || '” — Motivos: ' || labels || '. Justificativa: ' || v_note, 1000),
              coalesce(v_test, false));
    end if;
  end if;
  perform public.log_moderation('punish', c.id, c.target_type, c.item_id, c.comment_id, c.title, c.target_author_id, p_reasons, v_note);
  perform public.case_close_if_done(p_case);
end $$;

-- Traz de volta um conteúdo removido pela moderação (usado também pelos apelos, etapa 3).
create function public.admin_restore_content(p_target_type text, p_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_author uuid;
  v_title text;
  v_test boolean;
  v_item uuid;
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
  perform public.log_moderation('restore', null, p_target_type, v_item, case when p_target_type = 'comment' then p_id end,
                                v_title, v_author, null, nullif(trim(coalesce(p_note, '')), ''));
end $$;

-- Suspender (esconder durante a análise) deixa de resolver as denúncias: o caso do post,
-- se houver, passa a estar em análise por quem suspendeu. Reativar não mexe no caso.
create or replace function public.admin_suspend_item(p_item uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_author uuid;
  v_title text;
  v_test boolean;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_case uuid;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  update public.items
     set suspended_at = now(), suspended_by = auth.uid(), suspension_reason = left(v_reason, 500)
   where id = p_item and suspended_at is null
  returning author_id, title, is_test into v_author, v_title, v_test;
  if not found then raise exception 'Publicação não encontrada ou já suspensa.' using errcode = 'P0002'; end if;
  update public.moderation_cases
     set assigned_to = coalesce(assigned_to, auth.uid()), assigned_at = coalesce(assigned_at, now()),
         status = 'reviewing', updated_at = now()
   where target_type = 'item' and item_id = p_item and status <> 'closed'
  returning id into v_case;
  if v_author <> auth.uid() then
    insert into public.notifications (user_id, type, item_id, title, body, is_test)
    values (v_author, 'moderation', p_item, 'Sua publicação foi suspensa pela moderação',
            left('“' || v_title || '”' || coalesce(' — Motivo: ' || v_reason, ''), 1000), v_test);
  end if;
  perform public.log_moderation('suspend', v_case, 'item', p_item, null, v_title, v_author, null, v_reason);
end $$;

create or replace function public.admin_unsuspend_item(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_author uuid;
  v_title text;
  v_test boolean;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  update public.items
     set suspended_at = null, suspended_by = null, suspension_reason = null
   where id = p_item and suspended_at is not null
  returning author_id, title, is_test into v_author, v_title, v_test;
  if not found then raise exception 'Publicação não encontrada ou não está suspensa.' using errcode = 'P0002'; end if;
  if v_author <> auth.uid() then
    insert into public.notifications (user_id, type, item_id, title, body, is_test)
    values (v_author, 'moderation', p_item, 'Sua publicação foi reativada', '“' || v_title || '” voltou a aparecer para todos.', v_test);
  end if;
  perform public.log_moderation('unsuspend', null, 'item', p_item, null, v_title, v_author, null, null);
end $$;

-- Fila de casos. p_filter: active (aberto + em análise), open, reviewing, closed, all.
create function public.admin_case_queue(p_filter text default 'active')
returns table (
  id uuid, target_type text, item_id uuid, comment_id uuid, item_kind text, title text, body text,
  author_id uuid, author_name text, status text, outcome text, assigned_to uuid, assigned_name text, assigned_at timestamptz,
  reasons jsonb, total_reports int, pending_reports int, last_reported_at timestamptz,
  target_exists boolean, item_suspended boolean, target_removed boolean, item_is_test boolean, created_at timestamptz, closed_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return query
  select c.id, c.target_type, c.item_id, c.comment_id, i.kind, c.title, c.body,
         c.target_author_id, a.display_name, c.status, c.outcome, c.assigned_to, s.display_name, c.assigned_at,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'reason', cr.reason, 'verdict', cr.verdict,
                     'count', (select count(*) from public.reports r where r.case_id = c.id and r.reason = cr.reason))
                   order by cr.verdict = 'pending' desc, cr.reason)
                   from public.moderation_case_reasons cr where cr.case_id = c.id), '[]'::jsonb),
         (select count(*)::int from public.reports r where r.case_id = c.id),
         (select count(*)::int from public.reports r where r.case_id = c.id and r.status = 'pending'),
         (select max(r.created_at) from public.reports r where r.case_id = c.id),
         case c.target_type when 'item' then i.id is not null else cm.id is not null end,
         coalesce(i.suspended_at is not null, false),
         case c.target_type when 'item' then coalesce(i.removed_at is not null, false) else coalesce(cm.removed_at is not null, false) end,
         coalesce(i.is_test, false),
         c.created_at, c.closed_at
    from public.moderation_cases c
    left join public.items i on i.id = c.item_id
    left join public.comments cm on cm.id = c.comment_id
    left join public.profiles a on a.id = c.target_author_id
    left join public.profiles s on s.id = c.assigned_to
   where p_filter = 'all'
      or (p_filter = 'active' and c.status in ('open', 'reviewing'))
      or c.status = p_filter
   order by (c.status = 'closed'), (c.status = 'reviewing'), c.updated_at desc;
end $$;

-- Conteúdo fora do ar passa a incluir o removido pela moderação.
drop function public.admin_moderation_items();
create function public.admin_moderation_items()
returns table (
  id uuid, kind text, title text, subject_code text, author_name text, scan_status text, scan_reason text,
  suspended_at timestamptz, suspension_reason text, suspended_by_name text, is_test boolean, created_at timestamptz,
  removed_at timestamptz, removal_reasons text[], removal_note text, removed_by_name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return query
  select i.id, i.kind, i.title, i.subject_code, a.display_name, i.scan_status, i.scan_reason,
         i.suspended_at, i.suspension_reason, s.display_name, i.is_test, i.created_at,
         i.removed_at, i.removal_reasons, i.removal_note, r.display_name
    from public.items i
    left join public.profiles a on a.id = i.author_id
    left join public.profiles s on s.id = i.suspended_by
    left join public.profiles r on r.id = i.removed_by
   where i.scan_status in ('blocked', 'pending') or i.suspended_at is not null or i.removed_at is not null
   order by coalesce(i.removed_at, i.suspended_at, i.created_at) desc;
end $$;

-- Visão geral: casos no lugar das denúncias soltas, e o removido pela moderação.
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
    'test_items', (select count(*) from public.items where is_test)
  );
end $$;

-- As funções da fila antiga (por denúncia) saem: tudo passa pelo caso.
drop function public.admin_report_queue(text);
drop function public.admin_set_report_status(uuid[], text);

revoke execute on function public.admin_case_assign(uuid, boolean) from public, anon;
revoke execute on function public.admin_case_release(uuid) from public, anon;
revoke execute on function public.admin_case_absolve(uuid, text[], text) from public, anon;
revoke execute on function public.admin_case_punish(uuid, text[], text) from public, anon;
revoke execute on function public.admin_restore_content(text, uuid, text) from public, anon;
revoke execute on function public.admin_case_queue(text) from public, anon;
revoke execute on function public.admin_moderation_items() from public, anon;
grant execute on function public.admin_case_assign(uuid, boolean) to authenticated;
grant execute on function public.admin_case_release(uuid) to authenticated;
grant execute on function public.admin_case_absolve(uuid, text[], text) to authenticated;
grant execute on function public.admin_case_punish(uuid, text[], text) to authenticated;
grant execute on function public.admin_restore_content(text, uuid, text) to authenticated;
grant execute on function public.admin_case_queue(text) to authenticated;
grant execute on function public.admin_moderation_items() to authenticated;
