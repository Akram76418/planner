-- ═══════════════════════════════════════════════════════════════
-- عزل الأقسام: المسؤول الفرعي يرى ويدير ما أنشأه هو فقط في: الاختبارات وبنوك الأسئلة، الويبنار، أبحاث الماجستير،
-- المقابلات، الاستبيانات. المسؤول الرئيسي يرى الكل، ويمكنه منح مسؤول فرعي «يرى الكل» لقسم معيّن من شاشة المسؤولين
-- (مفاتيح الصلاحيات الجديدة: all_ex, all_wb, all_rs, all_iv, all_poll).
-- شغّله بعد كل ملفات هذه الأقسام، وأعد تشغيله بعد إعادة تشغيل أي منها (exams*.sql / webinar*.sql / research*.sql / interviews.sql / staff-polls...).
-- العناصر الموجودة قبل التشغيل بلا مالك: يراها المسؤول الرئيسي ومن معه «يرى الكل» فقط.
-- ═══════════════════════════════════════════════════════════════
do $$ begin
  if to_regclass('public.ex_banks') is null or to_regclass('public.wb_events') is null or to_regclass('public.rs_groups') is null or to_regclass('public.iv_sessions') is null or to_regclass('public.comm_polls') is null then raise exception 'شغّل ملفات الاختبارات (مع exams-bank) والويبنار والأبحاث والمقابلات والاستبيانات أولاً'; end if;
end $$;

-- «يرى الكل» لقسم: صلاحية القسم + مفتاح all_<القسم> (الرئيسي يملك كل المفاتيح)
create or replace function public.scope_all(k text) returns boolean language sql stable security definer set search_path = public as $$
  select public.admin_can(k) and public.admin_can('all_' || k)
$$;
revoke execute on function public.scope_all(text) from public, anon;
grant execute on function public.scope_all(text) to authenticated;

-- ───── الاختبارات وبنوك الأسئلة ─────
create or replace function public.ex_can_manage(p_exam bigint) returns boolean
language sql stable security definer set search_path = public set row_security = off as $$
  select public.scope_all('ex')
      or (public.admin_can('ex') and exists (select 1 from ex_exams e where e.id = p_exam and e.owner = auth.uid()))
      or (public.current_user_role() = 'professor' and exists (select 1 from ex_exams e where e.id = p_exam and e.owner = auth.uid()))
$$;
create or replace function public.ex_can_bank(p_bank bigint) returns boolean
language sql stable security definer set search_path = public set row_security = off as $$
  select public.scope_all('ex') or ((public.admin_can('ex') or public.current_user_role() = 'professor') and exists (select 1 from ex_banks b where b.id = p_bank and b.owner = auth.uid()))
$$;
drop policy if exists "ex banks mgr" on public.ex_banks;
create policy "ex banks mgr" on public.ex_banks for all to authenticated
  using (public.scope_all('ex') or ((public.admin_can('ex') or public.current_user_role() = 'professor') and owner = auth.uid()))
  with check (public.scope_all('ex') or ((public.admin_can('ex') or public.current_user_role() = 'professor') and owner = auth.uid()));
drop policy if exists "ex exams mgr" on public.ex_exams;
create policy "ex exams mgr" on public.ex_exams for all to authenticated
  using (public.scope_all('ex') or ((public.admin_can('ex') or public.current_user_role() = 'professor') and owner = auth.uid()))
  with check (public.scope_all('ex') or ((public.admin_can('ex') or public.current_user_role() = 'professor') and owner = auth.uid()));

-- ───── الويبنار ─────
create or replace function public.wb_is_mgr(eid bigint) returns boolean
language sql stable security definer set search_path = public set row_security = off as $$
  select auth.uid() is not null and (public.scope_all('wb') or exists (select 1 from wb_events e where e.id = eid and e.created_by = auth.uid()))
$$;

-- ───── أبحاث الماجستير: المسؤول يرى مجموعاته (عضويته) فقط ما لم يُمنح «يرى الكل» ─────
do $$
declare r record;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%admin_can(''rs'')%'
              and p.proname not in ('rs_group_create', 'rs_find_people')
  loop
    execute replace(pg_get_functiondef(r.oid), 'public.admin_can(''rs'')', 'public.scope_all(''rs'')');
  end loop;
end $$;

-- ───── المقابلات ─────
alter table public.iv_sessions add column if not exists owner uuid default auth.uid();
create or replace function public.iv_own(p_session bigint) returns boolean language sql stable security definer set search_path = public as $$
  select public.admin_can('iv') and (p_session is null or public.admin_can('all_iv') or exists (select 1 from iv_sessions where id = p_session and owner = auth.uid()))
$$;
create or replace function public.iv_own_cand(p_cand bigint) returns boolean language sql stable security definer set search_path = public as $$
  select public.iv_own((select session_id from iv_candidates where id = p_cand))
$$;
revoke execute on function public.iv_own(bigint), public.iv_own_cand(bigint) from public, anon;
grant execute on function public.iv_own(bigint), public.iv_own_cand(bigint) to authenticated;
do $$
declare r record; ex text; d text;
begin
  for r in select p.oid, p.proname, pg_get_function_arguments(p.oid) as args from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%admin_can(''iv'')%' and p.proname not in ('iv_own', 'iv_own_cand', 'iv_admin_list', 'iv_roles', 'iv_staff_list')
  loop
    if r.args like 'p_id bigint%' then ex := 'public.iv_own(p_id)';
    elsif r.args like '%p_session bigint%' then ex := 'public.iv_own(p_session)';
    elsif r.args like '%p_cand bigint%' then ex := 'public.iv_own_cand(p_cand)';
    else raise exception 'دالة مقابلات غير مصنّفة: %', r.proname; end if;
    d := replace(pg_get_functiondef(r.oid), 'public.admin_can(''iv'')', ex);
    execute d;
  end loop;
  -- قائمة الجلسات: ما يملكه المسؤول فقط
  d := pg_get_functiondef('public.iv_admin_list()'::regprocedure);
  d := replace(d, 'from iv_sessions s)', 'from iv_sessions s where public.iv_own(s.id))');
  execute d;
end $$;

-- ───── الاستبيانات ─────
alter table public.comm_polls add column if not exists created_by uuid default auth.uid();
create or replace function public.poll_own(p_id bigint) returns boolean language sql stable security definer set search_path = public as $$
  select public.admin_can('poll') and (public.admin_can('all_poll') or exists (select 1 from comm_polls where id = p_id and created_by = auth.uid()))
$$;
revoke execute on function public.poll_own(bigint) from public, anon;
grant execute on function public.poll_own(bigint) to authenticated;
do $$
declare r record;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%admin_can(''poll'')%' and p.proname <> 'poll_own' and pg_get_function_arguments(p.oid) like 'p_id bigint%'
  loop
    execute replace(pg_get_functiondef(r.oid), 'public.admin_can(''poll'')', 'public.poll_own(p_id)');
  end loop;
end $$;
select 'ready' as status;
