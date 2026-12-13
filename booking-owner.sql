-- ═══════════════════════════════════════════════════════════════
-- حجوزات المحاضرات: لكل حجز مالك. المسؤول الفرعي (صلاحية «حجز المحاضرات») يرى ويدير حجوزاته هو فقط،
-- والمسؤول الرئيسي يرى الكل. الحجوزات الموجودة حالياً تُنسب للمسؤول الرئيسي (owner = null).
-- شغّله بعد ملفات الحجز كلها (booking, booking-students, booking-cohort, booking-goals) وأعد تشغيله بعد أي إعادة تشغيل لها.
-- ═══════════════════════════════════════════════════════════════
do $$ begin
  if to_regclass('public.book_members') is null or to_regclass('public.book_notices') is null then raise exception 'شغّل ملفات الحجز أولاً'; end if;
end $$;

alter table public.book_offerings add column if not exists owner uuid references auth.users(id) on delete set null default auth.uid();

create or replace function public.bk_is_main() returns boolean language sql stable security definer set search_path = public as $$
  select public.current_user_role() = 'admin' and not exists (select 1 from public.admin_perms where user_id = auth.uid())
$$;
create or replace function public.bk_own(p_off bigint) returns boolean language sql stable security definer set search_path = public as $$
  select public.admin_can('book') and (public.bk_is_main() or exists (select 1 from public.book_offerings where id = p_off and owner = auth.uid()))
$$;
create or replace function public.bk_own_group(p_group bigint) returns boolean language sql stable security definer set search_path = public as $$
  select public.bk_own((select offering_id from public.book_groups where id = p_group))
$$;
create or replace function public.bk_own_topic(p_topic bigint) returns boolean language sql stable security definer set search_path = public as $$
  select public.bk_own((select offering_id from public.book_topics where id = p_topic))
$$;
create or replace function public.bk_own_any(p_group bigint, p_off bigint) returns boolean language sql stable security definer set search_path = public as $$
  select case when p_group is not null then public.bk_own_group(p_group) when p_off is not null then public.bk_own(p_off) else public.bk_is_main() end
$$;
revoke execute on function public.bk_is_main(), public.bk_own(bigint), public.bk_own_group(bigint), public.bk_own_topic(bigint), public.bk_own_any(bigint, bigint) from public, anon;
grant execute on function public.bk_is_main(), public.bk_own(bigint), public.bk_own_group(bigint), public.bk_own_topic(bigint), public.bk_own_any(bigint, bigint) to authenticated;

-- سياسات الجداول (القراءة والكتابة المباشرة من المتصفح)
drop policy if exists "book off all" on public.book_offerings;
drop policy if exists "book top all" on public.book_topics;
drop policy if exists "book grp all" on public.book_groups;
create policy "book off all" on public.book_offerings for all to authenticated using (public.bk_own(id)) with check (public.admin_can('book') and (public.bk_is_main() or owner = auth.uid()));
create policy "book top all" on public.book_topics for all to authenticated using (public.bk_own(offering_id)) with check (public.bk_own(offering_id));
create policy "book grp all" on public.book_groups for all to authenticated using (public.bk_own(offering_id)) with check (public.bk_own(offering_id));

-- تقييد كل دوال الإدارة بالمالك: يُستبدل فحص الصلاحية العام بفحص الملكية حسب معامل الدالة
do $$
declare r record; d text; ex text;
begin
  for r in select p.oid, p.proname, pg_get_function_arguments(p.oid) as args from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%admin_can(''book'')%'
              and p.proname not in ('book_add_offering', 'bk_admin_notices', 'bk_admin_notices_seen', 'bk_admin_notice_count', 'bk_own', 'bk_is_main')
  loop
    if r.args like '%p_group bigint%' and r.args like '%p_off bigint%' then ex := 'public.bk_own_any(p_group, p_off)';
    elsif r.args like '%p_off bigint%' then ex := 'public.bk_own(p_off)';
    elsif r.args like '%p_group bigint%' then ex := 'public.bk_own_group(p_group)';
    elsif r.args like '%p_topic bigint%' then ex := 'public.bk_own_topic(p_topic)';
    else raise exception 'دالة غير مصنّفة: %', r.proname; end if;
    d := replace(pg_get_functiondef(r.oid), 'public.admin_can(''book'')', ex);
    execute d;
  end loop;
end $$;

-- إنشاء حجز جديد: المالك هو المنشئ، ولا ينسخ من حجز غيره
create or replace function public.book_add_offering(p_semester text, p_course text, p_copy bigint default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare oid bigint; n int;
begin
  if not public.admin_can('book') then raise exception 'admin only'; end if;
  if p_copy is not null and not public.bk_own(p_copy) then raise exception 'not allowed'; end if;
  insert into book_offerings (semester, course, owner) values (trim(p_semester), trim(p_course), auth.uid()) returning id into oid;
  if p_copy is not null then
    insert into book_topics (offering_id, no, title, descr)
      select oid, row_number() over (order by no), title, descr from book_topics where offering_id = p_copy;
  end if;
  select count(*) into n from book_topics where offering_id = oid;
  insert into book_groups (offering_id, group_no) select oid, g from generate_series(1, n) g;
  return oid;
end $$;

-- الإشعارات: لكل مسؤول إشعارات حجوزاته فقط
create or replace function public.bk_admin_notices(p_limit integer default 60)
returns table(id bigint, kind text, created_at timestamptz, seen boolean, semester text, course text, group_no integer, user_name text, members bigint, cap integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.admin_can('book') then raise exception 'admin only'; end if;
  return query select n.id, n.kind, n.created_at, n.seen, o.semester, o.course, g.group_no, p.full_name,
      (select count(*) from book_members m where m.group_id = g.id) + jsonb_array_length(g.students), coalesce(g.cap, o.group_cap)
    from book_notices n join book_offerings o on o.id = n.offering_id join book_groups g on g.id = n.group_id left join profiles p on p.id = n.user_id
   where public.bk_own(o.id)
   order by n.id desc limit greatest(1, least(coalesce(p_limit, 60), 200));
end $$;
create or replace function public.bk_admin_notices_seen() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.admin_can('book') then raise exception 'admin only'; end if;
  update book_notices set seen = true where not seen and public.bk_own(offering_id);
end $$;
create or replace function public.bk_admin_notice_count() returns integer
language sql stable security definer set search_path = public as $$
  select case when public.admin_can('book') then (select count(*)::int from book_notices where not seen and public.bk_own(offering_id)) else 0 end
$$;
select 'ready' as status;
