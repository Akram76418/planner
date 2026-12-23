-- webinar-checks-push.sql: معلومات إرسال إشعار «سؤال الحضور» (تستدعيها دالة الحافة wb-check-push)
-- يُشغَّل بعد webinar-checks.sql. شغّله خارج أوقات الاختبارات.
-- مدة ظهور السؤال يحددها المدرس عند كل سؤال (لم تتغير).

create or replace function public.wb_check_notify_info(p_check bigint)
returns table(event_id bigint, title text, question text, secs integer, opened_at timestamptz)
language plpgsql stable security definer set search_path = public set row_security = off as $$
declare eid bigint;
begin
  select c.event_id into eid from wb_checks c where c.id = p_check;
  if eid is null or not public.wb_is_mgr(eid) then raise exception 'not allowed'; end if;
  return query select c.event_id, e.title, c.question, c.secs, c.opened_at
    from wb_checks c join wb_events e on e.id = c.event_id
    where c.id = p_check and c.opened_at is not null and not c.closed;
end $$;
revoke execute on function public.wb_check_notify_info(bigint) from public, anon;
grant execute on function public.wb_check_notify_info(bigint) to authenticated;
