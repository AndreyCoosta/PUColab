-- 0033: conta suspensa ou banida não cria nem edita eventos do calendário. Rode depois da 0032.
--
-- A 0026 (atividade por departamento) recriou "criar evento" e "editar evento" com a regra de
-- disciplina ou departamento (can_post_event(subject_code, dept)); no banco em uso ela foi aplicada
-- depois da punição de contas e tirou o bloqueio de conta punida que a 0031 tinha posto. Aqui as
-- duas regras ficam juntas. Numa instalação do zero a 0031 já cria isto; rodar de novo não muda nada.

drop policy if exists "criar evento" on public.calendar_events;
create policy "criar evento" on public.calendar_events for insert to authenticated
  with check (created_by = (select auth.uid()) and public.can_post_event(subject_code, dept)
              and (select public.my_restriction()) is null);

drop policy if exists "editar evento" on public.calendar_events;
create policy "editar evento" on public.calendar_events for update to authenticated
  using ((created_by = (select auth.uid()) and (select public.can_manage_calendar())) or (select public.is_admin()))
  with check ((created_by = (select auth.uid()) and public.can_post_event(subject_code, dept)
               and (select public.my_restriction()) is null)
              or (select public.is_admin()));
