-- webinar-zoom.sql: استيراد تقرير حضور Zoom لحساب مدة الحضور الفعلية (يُشغَّل بعد webinar-attendance.sql)
-- شغّله خارج أوقات الاختبارات.
create or replace function public.wb_in_aud(eid bigint, uid uuid) returns boolean
language plpgsql stable security definer set search_path = public set row_security = off as $$
declare e wb_events; p profiles;
begin
  select * into e from wb_events where id = eid; if not found then return false; end if;
  select * into p from profiles where id = uid; if not found then return false; end if;
  if exists (select 1 from wb_regs where event_id = eid and user_id = uid) then return true; end if;
  if exists (select 1 from comm_cohort_members m where m.user_id = uid and m.cohort_id = any (e.cohort_ids)) then return true; end if;
  if e.aud_students and p.role::text = 'student' and not public.wb_is_ext(uid) then return true; end if;
  if e.aud_external and p.role::text = 'student' and public.wb_is_ext(uid) then return true; end if;
  if e.aud_staff and p.role::text in ('professor', 'staff', 'admin') then return true; end if;
  return false;
end $$;

-- قائمة من يمكن مطابقتهم: جمهور الويبنار فقط (لا كل المستخدمين)
create or replace function public.wb_zoom_pool(p_id bigint)
returns table(user_id uuid, full_name text, university_id text)
language plpgsql stable security definer set search_path = public set row_security = off as $$
begin
  if not public.wb_is_mgr(p_id) then raise exception 'not allowed'; end if;
  return query select p.id, p.full_name, p.university_id from profiles p where public.wb_in_aud(p_id, p.id) order by p.full_name limit 3000;
end $$;

-- تطبيق المدد: p_rows = [{"u":"<uuid>","m":<دقائق>}]؛ تُرفع المدة ولا تُخفَّض، ويُسجَّل الحضور
create or replace function public.wb_zoom_apply(p_id bigint, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public set row_security = off as $$
declare x jsonb; n integer := 0; u uuid; m integer;
begin
  if not public.wb_is_mgr(p_id) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000 then raise exception 'بيانات غير صالحة'; end if;
  for x in select * from jsonb_array_elements(p_rows) loop
    u := (x->>'u')::uuid; m := least(greatest(coalesce((x->>'m')::numeric, 0), 0), 720)::integer;
    if not public.wb_in_aud(p_id, u) then continue; end if;
    insert into wb_regs (event_id, user_id, joined_at, seconds_present) values (p_id, u, now(), m * 60)
      on conflict (event_id, user_id) do update set seconds_present = greatest(wb_regs.seconds_present, m * 60), joined_at = coalesce(wb_regs.joined_at, now());
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function public.wb_in_aud(bigint, uuid), public.wb_zoom_pool(bigint), public.wb_zoom_apply(bigint, jsonb) from public, anon;
grant execute on function public.wb_in_aud(bigint, uuid), public.wb_zoom_pool(bigint), public.wb_zoom_apply(bigint, jsonb) to authenticated;
