-- 0026: Atividade Complementar é por departamento (não por disciplina). Rode depois da 0025.
--
-- course_departments: a que departamento cada curso pertence (o nome do departamento é o mesmo
--   de subjects.dept). Serve para o filtro "Minhas matérias" do calendário e para avisar os
--   alunos de uma atividade complementar. Confira e corrija com a lista oficial da PUC.
-- calendar_events.dept: o departamento da atividade complementar (kind = 'aula'). Ela não tem
--   disciplina; os outros tipos não têm departamento.
-- Quem cria: admin, qualquer departamento; professor, só os departamentos dele (profiles.departments).

-- ========== Curso → departamento ==========
create table public.course_departments (
  course text primary key,
  dept text not null
);
alter table public.course_departments enable row level security;
create policy "ler curso e departamento" on public.course_departments for select using (true);
revoke all on public.course_departments from anon, authenticated;
grant select on public.course_departments to anon, authenticated;

insert into public.course_departments (course, dept) values
  ('Administração', 'Administração'),
  ('Arquitetura e Urbanismo', 'Arquitetura e Urbanismo'),
  ('Artes Cênicas', 'Artes Cênicas'),
  ('Ciência da Computação', 'Informática'),
  ('Ciências Biológicas', 'Biologia'),
  ('Ciências Econômicas', 'Economia'),
  ('Ciências Sociais', 'Ciências Sociais'),
  ('Cinema', 'Cinema'),
  ('Comunicação Social', 'Comunicação Social'),
  ('Design', 'Artes e Design'),
  ('Direito', 'Direito'),
  ('Engenharia Ambiental', 'Engenharia'),
  ('Engenharia Civil', 'Engenharia Civil'),
  ('Engenharia de Computação', 'Engenharia'),
  ('Engenharia de Controle e Automação', 'Engenharia'),
  ('Engenharia de Materiais', 'Engenharia'),
  ('Engenharia de Petróleo', 'Engenharia'),
  ('Engenharia de Produção', 'Engenharia'),
  ('Engenharia Elétrica', 'Engenharia'),
  ('Engenharia Mecânica', 'Engenharia'),
  ('Engenharia Química', 'Engenharia'),
  ('Farmácia', 'Farmácia'),
  ('Filosofia', 'Filosofia'),
  ('Física', 'Física'),
  ('Geografia', 'Geografia e Meio Ambiente'),
  ('História', 'História'),
  ('Inteligência Artificial', 'Inteligência Artificial'),
  ('Jornalismo', 'Jornalismo'),
  ('Letras', 'Letras'),
  ('Matemática', 'Matemática'),
  ('Matemática Aplicada e Computacional', 'Matemática'),
  ('Neurociências', 'Neurociências'),
  ('Nutrição', 'Nutrição'),
  ('Pedagogia', 'Educação'),
  ('Psicologia', 'Psicologia'),
  ('Química', 'Química'),
  ('Relações Internacionais', 'Relações Internacionais'),
  ('Serviço Social', 'Serviço Social'),
  ('Sistemas de Informação', 'Informática'),
  ('Sustentabilidade', 'Sustentabilidade'),
  ('Teologia', 'Teologia')
on conflict (course) do update set dept = excluded.dept;

-- ========== Evento: departamento ==========
alter table public.calendar_events add column dept text check (dept is null or char_length(dept) between 1 and 120);
create index calendar_events_dept_idx on public.calendar_events (dept);

-- Atividades complementares que já existiam com disciplina passam para o departamento dela.
update public.calendar_events e
   set dept = s.dept, subject_code = null
  from public.subjects s
 where e.kind = 'aula' and e.subject_code = s.code;

alter table public.calendar_events add constraint calendar_events_dept_kind check (
  (kind = 'aula' and subject_code is null and dept is not null)
  or (kind <> 'aula' and dept is null)
);

grant insert (dept) on public.calendar_events to authenticated;
grant update (dept) on public.calendar_events to authenticated;

-- ========== Quem pode criar ==========
-- Admin: tudo. Professor: disciplina dele (user_subjects) ou, na atividade complementar,
-- departamento dele (profiles.departments).
create function public.can_post_event(p_subject text, p_dept text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin()
      or exists (
        select 1 from public.profiles p
         where p.id = auth.uid() and p.role = 'professor'
           and (
             (p_subject is not null and exists (
               select 1 from public.user_subjects us where us.user_id = p.id and us.subject_code = p_subject))
             or (p_dept is not null and p_dept = any (p.departments))
           )
      );
$$;
revoke execute on function public.can_post_event(text, text) from public, anon;
grant execute on function public.can_post_event(text, text) to authenticated;

drop policy "criar evento" on public.calendar_events;
create policy "criar evento" on public.calendar_events for insert to authenticated
  with check (created_by = (select auth.uid()) and public.can_post_event(subject_code, dept));

drop policy "editar evento" on public.calendar_events;
create policy "editar evento" on public.calendar_events for update to authenticated
  using ((created_by = (select auth.uid()) and (select public.can_manage_calendar())) or (select public.is_admin()))
  with check ((created_by = (select auth.uid()) and public.can_post_event(subject_code, dept)) or (select public.is_admin()));

drop function public.can_post_event(text);

-- ========== Aviso aos alunos ==========
-- Atividade complementar: alunos de um curso do departamento. Outros tipos: alunos da disciplina.
create or replace function public.notify_new_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.notify then return null; end if;
  if new.dept is not null then
    insert into public.notifications (user_id, type, event_id, actor_id)
    select p.id, 'event', new.id, new.created_by
      from public.profiles p
      join public.course_departments cd on cd.course = p.course
     where cd.dept = new.dept and p.role = 'aluno'
       and p.id is distinct from new.created_by and public.wants_notification(p.id, 'event');
  elsif new.subject_code is not null then
    insert into public.notifications (user_id, type, event_id, actor_id)
    select s, 'event', new.id, new.created_by
      from public.subject_students(new.subject_code) s
     where s is distinct from new.created_by and public.wants_notification(s, 'event');
  end if;
  return null;
end $$;
revoke execute on function public.notify_new_event() from public, anon, authenticated;
