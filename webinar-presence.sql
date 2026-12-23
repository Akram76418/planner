-- webinar-presence.sql: تثبيت احتساب الحضور من لحظة الدخول حتى الخروج.
-- يُشغَّل بعد webinar-segs.sql. شغّله خارج أوقات الاختبارات. آمن للتكرار.
--  1) الدخول: تُحتسب الدقيقة الأولى (تبدأ الفترة من لحظة الضغط على «انضم» لا بعد دقيقة).
--  2) الويبنارات الجديدة تُحتسب افتراضياً «من الانضمام حتى نهاية الويبنار».
--  3) تقرير Zoom هو المرجع الأدق للخروج: بعد استيراده تُعتمد مدة Zoom الفعلية لمن وردوا فيه (تزيد أو تنقص)،
--     ومن انضم في التطبيق ولم يرد في التقرير يُحتسب بمدة نبضات التطبيق فقط.
do $$ begin
  if to_regprocedure('public.wb_segs_of(wb_events, wb_regs)') is null then raise exception 'شغّل webinar-segs.sql أولاً'; end if;
end $$;

alter table public.wb_events add column if not exists zoom_imported boolean not null default false;
alter table public.wb_regs   add column if not exists zoom_checked  boolean not null default false;
alter table public.wb_events alter column from_join set default true;

create or replace function public.wb_eff_sec(e wb_events, r wb_regs) returns integer
language sql stable as $$
  select case
    when e.zoom_imported then r.seconds_present
    when e.from_join and r.joined_at is not null
      then greatest(r.seconds_present, least(e.duration_min * 60, greatest(0, floor(extract(epoch from (e.starts_at + make_interval(mins => e.duration_min)) - greatest(r.joined_at, e.starts_at)))::integer)))
    else r.seconds_present end
$$;

-- الدخول: تبدأ مدة النبضات وفترة الحضور من اللحظة الأولى
do $$ begin
  if to_regprocedure('public.wb_join_base(bigint)') is null then
    alter function public.wb_join(bigint) rename to wb_join_base;
  end if;
end $$;
create or replace function public.wb_join(p_id bigint) returns text
language plpgsql security definer set search_path = public set row_security = off as $$
declare lnk text; n integer;
begin
  lnk := public.wb_join_base(p_id);
  update wb_regs set last_seen = coalesce(last_seen, now()) where event_id = p_id and user_id = auth.uid() and joined_at is not null and last_seen is null;
  get diagnostics n = row_count;
  if n > 0 then insert into wb_segs (event_id, user_id, a, b, src) values (p_id, auth.uid(), now(), now(), 'ping'); end if;
  return lnk;
end $$;

-- استيراد Zoom: المدة الفعلية هي المعتمدة (تحلّ محل ما سبق) + فترات الدخول والخروج
create or replace function public.wb_zoom_apply(p_id bigint, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public set row_security = off as $$
declare x jsonb; n integer := 0; u uuid; m integer; v jsonb; a timestamptz; b timestamptz;
begin
  if not public.wb_is_mgr(p_id) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000 then raise exception 'بيانات غير صالحة'; end if;
  for x in select * from jsonb_array_elements(p_rows) loop
    u := (x->>'u')::uuid; m := least(greatest(coalesce((x->>'m')::numeric, 0), 0), 720)::integer;
    if not public.wb_in_aud(p_id, u) then continue; end if;
    insert into wb_regs (event_id, user_id, joined_at, seconds_present, zoom_checked) values (p_id, u, now(), m * 60, true)
      on conflict (event_id, user_id) do update set seconds_present = m * 60, zoom_checked = true, joined_at = coalesce(wb_regs.joined_at, now());
    if jsonb_typeof(x -> 's') = 'array' and jsonb_array_length(x -> 's') between 1 and 60 then
      delete from wb_segs where event_id = p_id and user_id = u;
      for v in select * from jsonb_array_elements(x -> 's') loop
        a := (v ->> 0)::timestamptz; b := (v ->> 1)::timestamptz;
        if b >= a and b - a <= interval '12 hours' then insert into wb_segs (event_id, user_id, a, b, src) values (p_id, u, a, b, 'zoom'); end if;
      end loop;
    end if;
    n := n + 1;
  end loop;
  if n > 0 then update wb_events set zoom_imported = true where id = p_id; end if;
  return n;
end $$;

-- شهادة/فترات: مع استيراد Zoom لا تُضاف فترة «من الانضمام حتى النهاية» الافتراضية
create or replace function public.wb_segs_of(e wb_events, r wb_regs) returns jsonb
language sql stable security definer set search_path = public set row_security = off as $$
  with s as (
    select a, b from wb_segs where event_id = e.id and user_id = r.user_id
    union all
    select greatest(r.joined_at, e.starts_at), e.starts_at + make_interval(mins => e.duration_min)
      where e.from_join and not e.zoom_imported and r.joined_at is not null and greatest(r.joined_at, e.starts_at) < e.starts_at + make_interval(mins => e.duration_min)
  ), o as (
    select a, b, max(b) over (order by a, b rows between unbounded preceding and 1 preceding) pm from s
  ), g as (
    select a, b, sum(case when pm is null or a > pm + interval '60 seconds' then 1 else 0 end) over (order by a, b) grp from o
  )
  select coalesce(jsonb_agg(x order by x ->> 'a'), '[]'::jsonb) from (
    select jsonb_build_object('a', min(a), 'b', max(b)) x from g group by grp having max(b) - min(a) >= interval '60 seconds') t
$$;

revoke execute on function public.wb_join(bigint), public.wb_join_base(bigint), public.wb_zoom_apply(bigint, jsonb), public.wb_segs_of(wb_events, wb_regs) from public, anon;
grant execute on function public.wb_join(bigint), public.wb_zoom_apply(bigint, jsonb), public.wb_segs_of(wb_events, wb_regs) to authenticated;
select 'ready' as status;
