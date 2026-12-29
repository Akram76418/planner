-- cohort-activity.sql: تفاصيل نشاط كل طالب (لتصدير Excel من «تقرير الشعب»). يُشغَّل بعد growth.sql و student-features.sql.
-- لا يغيّر أي بيانات؛ دالة قراءة فقط لمن يملك صلاحية «الطلبة».
create or replace function public.comm_cohort_students_activity()
returns table(cohort_id integer, cohort_name text, id uuid, full_name text, university_id text, last_sign_in timestamptz,
              default_pw boolean, ann_30 bigint, reads_30 bigint, last_read timestamptz)
language plpgsql stable security definer set search_path = public, auth set row_security = off as $$
begin
  if not public.admin_can('students') then raise exception 'admin only'; end if;
  return query
  select c.id, c.name, p.id, p.full_name, p.university_id, u.last_sign_in_at, coalesce(s.must_change, false),
    (select count(*) from comm_announcements a where a.cohort_id = c.id and a.created_at > now() - interval '30 days'),
    (select count(*) from comm_ann_reads r join comm_announcements a on a.id = r.ann_id
       where r.user_id = p.id and a.cohort_id = c.id and a.created_at > now() - interval '30 days'),
    (select max(r.at) from comm_ann_reads r where r.user_id = p.id)
  from profiles p
  join auth.users u on u.id = p.id
  left join comm_cohort_members m on m.user_id = p.id
  left join comm_cohorts c on c.id = m.cohort_id
  left join comm_pw_status s on s.user_id = p.id
  where p.role = 'student' and (c.id is null or c.is_active)
  order by c.name nulls last, p.full_name;
end $$;
revoke execute on function public.comm_cohort_students_activity() from public, anon;
grant execute on function public.comm_cohort_students_activity() to authenticated;
