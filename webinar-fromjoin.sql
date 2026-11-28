-- webinar-fromjoin.sql: خيار لكل ويبنار «احسب المدة من وقت الانضمام حتى نهاية الويبنار»
-- يُشغَّل بعد webinar-attendance.sql و webinar-cert.sql (وإن أعدتَ تشغيلهما فأعد تشغيل هذا بعدهما). شغّله خارج أوقات الاختبارات.
alter table public.wb_events add column if not exists from_join boolean not null default false;

-- المدة الفعلية بالثواني: الأكبر بين النبضات والمدة من الانضمام حتى النهاية (إن فُعّل الخيار)
create or replace function public.wb_eff_sec(e wb_events, r wb_regs) returns integer
language sql stable as $$
  select case when e.from_join and r.joined_at is not null
    then greatest(r.seconds_present, least(e.duration_min * 60, greatest(0, floor(extract(epoch from (e.starts_at + make_interval(mins => e.duration_min)) - greatest(r.joined_at, e.starts_at)))::integer)))
    else r.seconds_present end
$$;

create or replace function public.wb_fj_get(p_id bigint) returns boolean
language plpgsql stable security definer set search_path = public set row_security = off as $$
begin
  if not public.wb_is_mgr(p_id) then raise exception 'not allowed'; end if;
  return (select from_join from wb_events where id = p_id);
end $$;
create or replace function public.wb_fj_set(p_id bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public set row_security = off as $$
begin
  if not public.wb_is_mgr(p_id) then raise exception 'not allowed'; end if;
  update wb_events set from_join = coalesce(p_on, false) where id = p_id;
end $$;

drop function if exists public.wb_attendees(bigint);
create function public.wb_attendees(p_id bigint)
returns table(user_id uuid, full_name text, acct_role text, university_id text, registered_at timestamptz, joined_at timestamptz, minutes integer)
language plpgsql stable security definer set search_path = public set row_security = off as $$
declare e wb_events;
begin
  if not public.wb_is_mgr(p_id) then raise exception 'not allowed'; end if;
  select * into e from wb_events where id = p_id;
  return query select r.user_id, p.full_name, p.role::text, p.university_id, r.registered_at, r.joined_at, (public.wb_eff_sec(e, r) / 60)::integer
    from wb_regs r left join profiles p on p.id = r.user_id where r.event_id = p_id order by (r.joined_at is null), p.full_name;
end $$;

drop function if exists public.wb_cert(bigint);
create function public.wb_cert(p_id bigint)
returns table(full_name text, title text, speaker text, starts_at timestamptz, duration_min integer, minutes integer, org text, logo boolean, signer text)
language plpgsql stable security definer set search_path = public set row_security = off as $$
declare e wb_events; r wb_regs; s integer;
begin
  select * into e from wb_events where id = p_id; if not found then raise exception 'غير موجود'; end if;
  select * into r from wb_regs where event_id = p_id and user_id = auth.uid() and joined_at is not null;
  if not found then raise exception 'الشهادة لمن سُجّل حضوره'; end if;
  s := public.wb_eff_sec(e, r);
  if e.min_minutes is not null and s < e.min_minutes * 60 then
    raise exception 'تُصدر الشهادة لمن حضر % دقيقة على الأقل. مدة حضورك المسجّلة: % دقيقة.', e.min_minutes, (s / 60);
  end if;
  return query select p.full_name, e.title, e.speaker, e.starts_at, e.duration_min, (s / 60)::integer, e.cert_org, e.cert_logo, e.cert_signer from profiles p where p.id = auth.uid();
end $$;

revoke execute on function public.wb_eff_sec(wb_events, wb_regs), public.wb_fj_get(bigint), public.wb_fj_set(bigint, boolean), public.wb_attendees(bigint), public.wb_cert(bigint) from public, anon;
grant execute on function public.wb_eff_sec(wb_events, wb_regs), public.wb_fj_get(bigint), public.wb_fj_set(bigint, boolean), public.wb_attendees(bigint), public.wb_cert(bigint) to authenticated;
