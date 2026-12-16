-- webinar-segs.sql: فترات الحضور الفعلية (متقطعة) تظهر في الشهادة مع الإجمالي.
-- يُشغَّل بعد webinar-fromjoin.sql (وإن أعدتَ تشغيل attendance/zoom/fromjoin فأعد تشغيله بعدها). شغّله خارج أوقات الاختبارات.
do $$ begin
  if to_regprocedure('public.wb_eff_sec(wb_events, wb_regs)') is null then raise exception 'شغّل webinar-fromjoin.sql أولاً'; end if;
end $$;

create table if not exists public.wb_segs (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.wb_events(id) on delete cascade,
  user_id uuid not null,
  a timestamptz not null,
  b timestamptz not null check (b >= a),
  src text not null default 'ping' check (src in ('ping', 'zoom'))
);
create index if not exists wb_segs_ev_u on public.wb_segs (event_id, user_id);
alter table public.wb_segs enable row level security;
revoke all on public.wb_segs from public, anon, authenticated;

-- النبضة: تمدّد الفترة الجارية، وتبدأ فترة جديدة إن انقطعت النبضات أكثر من دقيقتين ونصف
create or replace function public.wb_ping(p_id bigint) returns integer
language plpgsql security definer set search_path = public set row_security = off as $$
declare e wb_events; r wb_regs; gap numeric; sec integer; sid bigint;
begin
  select * into e from wb_events where id = p_id; if not found or e.cancelled then return 0; end if;
  select * into r from wb_regs where event_id = p_id and user_id = auth.uid() and joined_at is not null;
  if not found then return 0; end if;
  if not (now() >= e.starts_at - make_interval(mins => e.open_before_min) and now() <= e.starts_at + make_interval(mins => e.duration_min) + interval '60 minutes') then
    return r.seconds_present;
  end if;
  gap := case when r.last_seen is null then 0 else extract(epoch from now() - r.last_seen) end;
  sec := r.seconds_present + least(greatest(gap, 0), 75)::integer;
  update wb_regs set seconds_present = sec, last_seen = now() where event_id = p_id and user_id = auth.uid();
  sid := null;
  if r.last_seen is not null and gap <= 150 then
    select id into sid from wb_segs where event_id = p_id and user_id = auth.uid() and src = 'ping' order by b desc limit 1;
  end if;
  if sid is not null then update wb_segs set b = now() where id = sid;
  else insert into wb_segs (event_id, user_id, a, b, src) values (p_id, auth.uid(), now(), now(), 'ping'); end if;
  return sec;
end $$;

-- فترات الحضور المدموجة لشخص (ثوانٍ متجاورة ≤ 60 تُدمج؛ وما دون دقيقة يُهمل)
create or replace function public.wb_segs_of(e wb_events, r wb_regs) returns jsonb
language sql stable security definer set search_path = public set row_security = off as $$
  with s as (
    select a, b from wb_segs where event_id = e.id and user_id = r.user_id
    union all
    select greatest(r.joined_at, e.starts_at), e.starts_at + make_interval(mins => e.duration_min)
      where e.from_join and r.joined_at is not null and greatest(r.joined_at, e.starts_at) < e.starts_at + make_interval(mins => e.duration_min)
  ), o as (
    select a, b, max(b) over (order by a, b rows between unbounded preceding and 1 preceding) pm from s
  ), g as (
    select a, b, sum(case when pm is null or a > pm + interval '60 seconds' then 1 else 0 end) over (order by a, b) grp from o
  )
  select coalesce(jsonb_agg(x order by x ->> 'a'), '[]'::jsonb) from (
    select jsonb_build_object('a', min(a), 'b', max(b)) x from g group by grp having max(b) - min(a) >= interval '60 seconds') t
$$;

-- تقرير Zoom: p_rows = [{"u":uuid,"m":دقائق,"s":[["ISO","ISO"],...]}] — الفترات اختيارية وتحلّ محل فترات Zoom السابقة للشخص
create or replace function public.wb_zoom_apply(p_id bigint, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public set row_security = off as $$
declare x jsonb; n integer := 0; u uuid; m integer; v jsonb; a timestamptz; b timestamptz;
begin
  if not public.wb_is_mgr(p_id) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000 then raise exception 'بيانات غير صالحة'; end if;
  for x in select * from jsonb_array_elements(p_rows) loop
    u := (x->>'u')::uuid; m := least(greatest(coalesce((x->>'m')::numeric, 0), 0), 720)::integer;
    if not public.wb_in_aud(p_id, u) then continue; end if;
    insert into wb_regs (event_id, user_id, joined_at, seconds_present) values (p_id, u, now(), m * 60)
      on conflict (event_id, user_id) do update set seconds_present = greatest(wb_regs.seconds_present, m * 60), joined_at = coalesce(wb_regs.joined_at, now());
    if jsonb_typeof(x -> 's') = 'array' and jsonb_array_length(x -> 's') between 1 and 60 then
      delete from wb_segs where event_id = p_id and user_id = u and src = 'zoom';
      for v in select * from jsonb_array_elements(x -> 's') loop
        a := (v ->> 0)::timestamptz; b := (v ->> 1)::timestamptz;
        if b >= a and b - a <= interval '12 hours' then insert into wb_segs (event_id, user_id, a, b, src) values (p_id, u, a, b, 'zoom'); end if;
      end loop;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

drop function if exists public.wb_cert(bigint);
create function public.wb_cert(p_id bigint)
returns table(full_name text, title text, speaker text, starts_at timestamptz, duration_min integer, minutes integer, org text, logo boolean, signer text, segs jsonb)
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
  return query select p.full_name, e.title, e.speaker, e.starts_at, e.duration_min, (s / 60)::integer, e.cert_org, e.cert_logo, e.cert_signer, public.wb_segs_of(e, r)
    from profiles p where p.id = auth.uid();
end $$;

revoke execute on function public.wb_ping(bigint), public.wb_segs_of(wb_events, wb_regs), public.wb_zoom_apply(bigint, jsonb), public.wb_cert(bigint) from public, anon;
grant execute on function public.wb_ping(bigint), public.wb_segs_of(wb_events, wb_regs), public.wb_zoom_apply(bigint, jsonb), public.wb_cert(bigint) to authenticated;
select 'ready' as status;
