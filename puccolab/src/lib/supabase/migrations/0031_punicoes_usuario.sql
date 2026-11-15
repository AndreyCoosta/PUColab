-- 0031: punições de conta (etapa 2 da moderação) e contexto para os admins. Rode depois da 0030.
--
-- Suspensão (com prazo): a pessoa só pode VOTAR — não publica, não comenta, não denuncia.
-- Banimento (sem prazo): a pessoa continua entrando, mas só VÊ e BAIXA (não vota também).
-- O bloqueio é feito aqui, pelo RLS: não adianta chamar a API direto.
-- Admins não podem ser punidos (para ninguém ficar trancado fora do painel).
-- Toda punição e toda retirada vão para o histórico (moderation_log) e o usuário é avisado.

-- ========== Punições ==========
create table public.account_sanctions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('suspension', 'ban')),
  reasons text[] not null default '{}',
  note text not null check (char_length(note) between 5 and 1000),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,                      -- só a suspensão tem prazo
  case_id uuid references public.moderation_cases(id) on delete set null,
  item_id uuid,                             -- sem FK: a punição continua se o conteúdo for apagado
  comment_id uuid,
  target_title text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  lifted_at timestamptz,
  lifted_by uuid references public.profiles(id) on delete set null,
  lift_note text check (lift_note is null or char_length(lift_note) <= 1000),
  check ((kind = 'suspension') = (ends_at is not null))
);
create index account_sanctions_user_idx on public.account_sanctions (user_id, created_at desc);

alter table public.account_sanctions enable row level security;
create policy "ver minhas punicoes" on public.account_sanctions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
revoke all on public.account_sanctions from anon, authenticated;
grant select on public.account_sanctions to authenticated;

-- O histórico guarda até quando foi a suspensão.
alter table public.moderation_log add column ends_at timestamptz;

-- Restrição ativa de alguém: 'ban', 'suspension' ou null. O banimento vale mais.
create function public.account_restriction(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.account_sanctions s
                  where s.user_id = p_user and s.kind = 'ban' and s.lifted_at is null) then 'ban'
    when exists (select 1 from public.account_sanctions s
                  where s.user_id = p_user and s.kind = 'suspension' and s.lifted_at is null and s.ends_at > now()) then 'suspension'
  end;
$$;
revoke execute on function public.account_restriction(uuid) from public, anon, authenticated;

-- A do próprio usuário (usada nas policies).
create function public.my_restriction() returns text
language sql stable security definer set search_path = '' as $$
  select public.account_restriction(auth.uid());
$$;
revoke execute on function public.my_restriction() from public, anon;
grant execute on function public.my_restriction() to authenticated;

-- Situação da conta para a tela (a punição ativa que manda, ou null).
create function public.my_account_status() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
           'id', s.id, 'kind', s.kind, 'reasons', s.reasons, 'note', s.note,
           'starts_at', s.starts_at, 'ends_at', s.ends_at, 'target_title', s.target_title)
    from public.account_sanctions s
   where s.user_id = auth.uid() and s.lifted_at is null
     and (s.kind = 'ban' or s.ends_at > now())
   order by s.kind = 'ban' desc, s.ends_at desc nulls first
   limit 1;
$$;
revoke execute on function public.my_account_status() from public, anon;
grant execute on function public.my_account_status() to authenticated;

-- ========== Barrar no banco ==========
-- Suspenso ou banido: não publica, não edita, não comenta, não denuncia, não envia arquivo.
drop policy "criar item" on public.items;
create policy "criar item" on public.items for insert to authenticated
  with check (author_id = (select auth.uid()) and ((not is_test) or (select public.is_admin()))
              and (select public.my_restriction()) is null);

drop policy "editar item" on public.items;
create policy "editar item" on public.items for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()) and (select public.my_restriction()) is null);

drop policy "criar comment" on public.comments;
create policy "criar comment" on public.comments for insert to authenticated
  with check (author_id = (select auth.uid())
              and exists (select 1 from public.items i where i.id = comments.item_id)
              and (select public.my_restriction()) is null);

drop policy "editar comment" on public.comments;
create policy "editar comment" on public.comments for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()) and (select public.my_restriction()) is null);

drop policy "denunciar" on public.reports;
create policy "denunciar" on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and (select public.my_restriction()) is null);

drop policy "enviar material" on storage.objects;
create policy "enviar material" on storage.objects for insert to authenticated
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = ((select auth.uid()))::text
              and (select public.my_restriction()) is null);

-- Disciplina: só admin cria (0027), e admin não é punido; nada a mudar aqui.

-- Eventos: as regras da 0026 (disciplina ou departamento), mais a conta sem punição.
drop policy "criar evento" on public.calendar_events;
create policy "criar evento" on public.calendar_events for insert to authenticated
  with check (created_by = (select auth.uid()) and public.can_post_event(subject_code, dept)
              and (select public.my_restriction()) is null);

drop policy "editar evento" on public.calendar_events;
create policy "editar evento" on public.calendar_events for update to authenticated
  using ((created_by = (select auth.uid()) and (select public.can_manage_calendar())) or (select public.is_admin()))
  with check ((created_by = (select auth.uid()) and public.can_post_event(subject_code, dept)
               and (select public.my_restriction()) is null)
              or (select public.is_admin()));

drop policy "editar perfil" on public.profiles;
create policy "editar perfil" on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check ((select public.my_restriction()) is null);

-- Votos: o suspenso continua votando; o banido não (só vê e baixa). Ler os próprios votos continua.
drop policy "meus votos" on public.votes;
create policy "ler meus votos" on public.votes for select to authenticated using (user_id = (select auth.uid()));
create policy "votar" on public.votes for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.my_restriction()) is distinct from 'ban');
create policy "mudar voto" on public.votes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (select public.my_restriction()) is distinct from 'ban');
create policy "tirar voto" on public.votes for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.my_restriction()) is distinct from 'ban');

drop policy "meus votos em comentarios" on public.comment_votes;
create policy "ler meus votos em comentarios" on public.comment_votes for select to authenticated using (user_id = (select auth.uid()));
create policy "votar em comentario" on public.comment_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.my_restriction()) is distinct from 'ban');
create policy "mudar voto em comentario" on public.comment_votes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (select public.my_restriction()) is distinct from 'ban');
create policy "tirar voto em comentario" on public.comment_votes for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.my_restriction()) is distinct from 'ban');

-- ========== Aplicar e retirar punições (só admins) ==========
-- p_kind: 'suspension' (exige p_ends_at no futuro, até 1 ano) ou 'ban' (sem prazo).
-- Uma punição nova substitui a que estiver valendo. p_case / p_item ligam a punição ao caso ou
-- ao material que a motivou (aparecem no histórico e no aviso).
create function public.admin_sanction_user(
  p_user uuid, p_kind text, p_ends_at timestamptz, p_note text,
  p_reasons text[] default '{}', p_case uuid default null, p_item uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_note text := trim(coalesce(p_note, ''));
  v_id uuid;
  v_title text;
  v_comment uuid;
  v_item uuid := p_item;
  v_target text;
  v_test boolean := false;
  v_when text;
  labels text;
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  if p_user is null or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'Usuário não encontrado.' using errcode = 'P0002';
  end if;
  if p_user = auth.uid() then raise exception 'Você não pode punir a própria conta.' using errcode = '22023'; end if;
  if exists (select 1 from public.profiles where id = p_user and is_admin) then
    raise exception 'Não é possível punir a conta de um admin.' using errcode = '22023';
  end if;
  if p_kind not in ('suspension', 'ban') then raise exception 'Tipo de punição inválido.' using errcode = '22023'; end if;
  if p_kind = 'suspension' and (p_ends_at is null or p_ends_at <= now() + interval '1 minute') then
    raise exception 'Escolha um prazo de suspensão no futuro.' using errcode = '22023';
  end if;
  if p_kind = 'suspension' and p_ends_at > now() + interval '366 days' then
    raise exception 'A suspensão pode durar no máximo 1 ano. Para mais que isso, use o banimento.' using errcode = '22023';
  end if;
  if char_length(v_note) < 5 then raise exception 'Escreva a justificativa (pelo menos 5 caracteres).' using errcode = '22023'; end if;
  if char_length(v_note) > 1000 then raise exception 'Justificativa de até 1000 caracteres.' using errcode = '22023'; end if;

  if p_case is not null then
    select c.title, c.item_id, c.comment_id, c.target_type into v_title, v_item, v_comment, v_target
      from public.moderation_cases c where c.id = p_case;
    if v_item is not null then select is_test into v_test from public.items where id = v_item; end if;
  elsif p_item is not null then
    select title, is_test into v_title, v_test from public.items where id = p_item;
    v_target := 'item';
  end if;

  update public.account_sanctions
     set lifted_at = now(), lifted_by = auth.uid(), lift_note = 'Substituída por uma nova punição.'
   where user_id = p_user and lifted_at is null;

  insert into public.account_sanctions (user_id, kind, reasons, note, ends_at, case_id, item_id, comment_id, target_title, created_by)
  values (p_user, p_kind, coalesce(p_reasons, '{}'), v_note, case when p_kind = 'suspension' then p_ends_at end,
          p_case, v_item, v_comment, v_title, auth.uid())
  returning id into v_id;

  insert into public.moderation_log (admin_id, action, case_id, target_type, item_id, comment_id, target_title, target_user_id, reasons, note, ends_at)
  values (auth.uid(), case p_kind when 'ban' then 'ban_user' else 'suspend_user' end, p_case, v_target, v_item, v_comment,
          v_title, p_user, coalesce(p_reasons, '{}'), v_note, case when p_kind = 'suspension' then p_ends_at end);

  select string_agg(public.reason_label(r), ', ') into labels from unnest(coalesce(p_reasons, '{}')) r;
  v_when := to_char(p_ends_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI');
  insert into public.notifications (user_id, type, title, body, actor_id, is_test)
  values (
    p_user, 'moderation',
    case p_kind when 'ban' then 'Sua conta foi banida' else 'Sua conta foi suspensa até ' || v_when end,
    left(
      case p_kind
        when 'ban' then 'Você ainda pode ver e baixar materiais, mas não pode mais publicar, comentar, votar nem denunciar. '
        else 'Até lá você só pode votar: não pode publicar, comentar nem denunciar. '
      end
      || coalesce('Motivos: ' || labels || '. ', '')
      || 'Justificativa: ' || v_note,
      1000),
    auth.uid(), coalesce(v_test, false)
  );
  return v_id;
end $$;

-- Tira uma punição antes da hora (a suspensão também acaba sozinha no prazo).
create function public.admin_lift_sanction(p_sanction uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.account_sanctions;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  update public.account_sanctions
     set lifted_at = now(), lifted_by = auth.uid(), lift_note = left(v_note, 1000)
   where id = p_sanction and lifted_at is null and (kind = 'ban' or ends_at > now())
  returning * into s;
  if not found then raise exception 'Esta punição já não está valendo.' using errcode = 'P0002'; end if;

  insert into public.moderation_log (admin_id, action, case_id, target_type, item_id, comment_id, target_title, target_user_id, reasons, note, ends_at)
  values (auth.uid(), 'lift_sanction', s.case_id, null, s.item_id, s.comment_id, s.target_title, s.user_id, s.reasons, v_note, s.ends_at);

  insert into public.notifications (user_id, type, title, body, actor_id)
  values (s.user_id, 'moderation',
          case s.kind when 'ban' then 'Seu banimento foi retirado' else 'Sua suspensão foi retirada' end,
          left('Sua conta voltou ao normal: você já pode publicar, comentar, votar e denunciar.'
               || coalesce(' Observação da moderação: ' || v_note, ''), 1000),
          auth.uid());
end $$;

-- ========== Contexto para os admins ==========
-- Autor: o que já foi moderado dele e as punições (ativa e anteriores).
create function public.admin_user_context(p_user uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return (
    select json_build_object(
      'user_id', p.id,
      'display_name', p.display_name,
      'is_admin', p.is_admin,
      'joined_at', p.created_at,
      'items', (select count(*) from public.items i where i.author_id = p.id and not i.is_test),
      'comments', (select count(*) from public.comments c where c.author_id = p.id),
      'items_suspended', (select count(*) from public.items i where i.author_id = p.id and i.suspended_at is not null),
      'items_removed', (select count(*) from public.items i where i.author_id = p.id and i.removed_at is not null),
      'comments_removed', (select count(*) from public.comments c where c.author_id = p.id and c.removed_at is not null),
      'items_blocked', (select count(*) from public.items i where i.author_id = p.id and i.scan_status = 'blocked'),
      'reports_confirmed_against', (select count(*) from public.reports r where r.target_author_id = p.id and r.status = 'resolved'),
      'restriction', public.account_restriction(p.id),
      'sanctions', coalesce((
        select json_agg(json_build_object(
                 'id', s.id, 'kind', s.kind, 'reasons', s.reasons, 'note', s.note,
                 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'target_title', s.target_title,
                 'lifted_at', s.lifted_at, 'lift_note', s.lift_note,
                 'created_by_name', a.display_name,
                 'active', s.lifted_at is null and (s.kind = 'ban' or s.ends_at > now()))
               order by s.created_at desc)
          from public.account_sanctions s
          left join public.profiles a on a.id = s.created_by
         where s.user_id = p.id), '[]'::json)
    )
    from public.profiles p where p.id = p_user
  );
end $$;

-- Denunciantes: quantas denúncias deram em punição (resolved) e quantas foram improcedentes
-- (dismissed). As "sem decisão" (moot) e as pendentes não contam na taxa.
create function public.admin_reporter_stats(p_users uuid[])
returns table (user_id uuid, confirmed int, dismissed int, pending int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return query
  select u,
         (select count(*)::int from public.reports r where r.reporter_id = u and r.status = 'resolved'),
         (select count(*)::int from public.reports r where r.reporter_id = u and r.status = 'dismissed'),
         (select count(*)::int from public.reports r where r.reporter_id = u and r.status in ('pending', 'reviewing'))
    from unnest(p_users) as u;
end $$;

-- A fila de casos e o conteúdo fora do ar passam a dizer quem é o autor e se ele está punido.
drop function public.admin_case_queue(text);
create function public.admin_case_queue(p_filter text default 'active')
returns table (
  id uuid, target_type text, item_id uuid, comment_id uuid, item_kind text, title text, body text,
  author_id uuid, author_name text, author_restriction text, status text, outcome text, assigned_to uuid, assigned_name text, assigned_at timestamptz,
  reasons jsonb, total_reports int, pending_reports int, last_reported_at timestamptz,
  target_exists boolean, item_suspended boolean, target_removed boolean, item_is_test boolean, created_at timestamptz, closed_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return query
  select c.id, c.target_type, c.item_id, c.comment_id, i.kind, c.title, c.body,
         c.target_author_id, a.display_name, public.account_restriction(c.target_author_id),
         c.status, c.outcome, c.assigned_to, s.display_name, c.assigned_at,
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

drop function public.admin_moderation_items();
create function public.admin_moderation_items()
returns table (
  id uuid, kind text, title text, subject_code text, author_id uuid, author_name text, author_restriction text,
  scan_status text, scan_reason text,
  suspended_at timestamptz, suspension_reason text, suspended_by_name text, is_test boolean, created_at timestamptz,
  removed_at timestamptz, removal_reasons text[], removal_note text, removed_by_name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas admins.' using errcode = '42501'; end if;
  return query
  select i.id, i.kind, i.title, i.subject_code, i.author_id, a.display_name, public.account_restriction(i.author_id),
         i.scan_status, i.scan_reason,
         i.suspended_at, i.suspension_reason, s.display_name, i.is_test, i.created_at,
         i.removed_at, i.removal_reasons, i.removal_note, r.display_name
    from public.items i
    left join public.profiles a on a.id = i.author_id
    left join public.profiles s on s.id = i.suspended_by
    left join public.profiles r on r.id = i.removed_by
   where i.scan_status in ('blocked', 'pending') or i.suspended_at is not null or i.removed_at is not null
   order by coalesce(i.removed_at, i.suspended_at, i.created_at) desc;
end $$;

-- Visão geral: contas punidas agora.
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
    'users_banned', (select count(distinct user_id) from public.account_sanctions where kind = 'ban' and lifted_at is null)
  );
end $$;

revoke execute on function public.admin_sanction_user(uuid, text, timestamptz, text, text[], uuid, uuid) from public, anon;
revoke execute on function public.admin_lift_sanction(uuid, text) from public, anon;
revoke execute on function public.admin_user_context(uuid) from public, anon;
revoke execute on function public.admin_reporter_stats(uuid[]) from public, anon;
revoke execute on function public.admin_case_queue(text) from public, anon;
revoke execute on function public.admin_moderation_items() from public, anon;
grant execute on function public.admin_sanction_user(uuid, text, timestamptz, text, text[], uuid, uuid) to authenticated;
grant execute on function public.admin_lift_sanction(uuid, text) to authenticated;
grant execute on function public.admin_user_context(uuid) to authenticated;
grant execute on function public.admin_reporter_stats(uuid[]) to authenticated;
grant execute on function public.admin_case_queue(text) to authenticated;
grant execute on function public.admin_moderation_items() to authenticated;
