-- 0015: professor só cria evento no calendário para as disciplinas dele. Rode depois da 0014.
--
-- "Disciplinas dele" = as que estão em user_subjects (0012), escolhidas no cadastro.
-- Professor: disciplina obrigatória e precisa ser uma das dele (ao criar e ao editar).
-- Admin: qualquer disciplina, ou nenhuma (evento geral).

create function public.can_post_event(p_subject text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin()
      or (
        p_subject is not null
        and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'professor')
        and exists (select 1 from public.user_subjects us where us.user_id = auth.uid() and us.subject_code = p_subject)
      );
$$;
revoke execute on function public.can_post_event(text) from public, anon;
grant execute on function public.can_post_event(text) to authenticated;

drop policy "criar evento" on public.calendar_events;
create policy "criar evento" on public.calendar_events for insert to authenticated
  with check (created_by = (select auth.uid()) and public.can_post_event(subject_code));

drop policy "editar evento" on public.calendar_events;
create policy "editar evento" on public.calendar_events for update to authenticated
  using ((created_by = (select auth.uid()) and (select public.can_manage_calendar())) or (select public.is_admin()))
  with check ((created_by = (select auth.uid()) and public.can_post_event(subject_code)) or (select public.is_admin()));
