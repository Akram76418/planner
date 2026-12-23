-- webinar-certpub.sql: زر «نشر شهادات الحضور» لكل ويبنار. شغّله بعد webinar-segs.sql (وبعد webinar-presence.sql إن شغّلته).
-- الويبنارات الموجودة تبقى شهاداتها منشورة؛ والجديدة تبدأ غير منشورة حتى تنشرها أنت.
do $$ begin
  if to_regprocedure('public.wb_segs_of(wb_events, wb_regs)') is null then raise exception 'شغّل webinar-segs.sql أولاً'; end if;
end $$;

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'wb_events' and column_name = 'cert_published') then
    alter table public.wb_events add column cert_published boolean not null default true;   -- القائمة حالياً: منشورة
    alter table public.wb_events alter column cert_published set default false;             -- الجديدة: غير منشورة
  end if;
end $$;

create or replace function public.wb_certpub_get(p_id bigint) returns boolean
language plpgsql stable security definer set search_path = public set row_security = off as $$
begin
  if not public.wb_is_mgr(p_id) then raise exception 'not allowed'; end if;
  return (select cert_published from wb_events where id = p_id);
end $$;

create or replace function public.wb_certpub_set(p_id bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public set row_security = off as $$
begin
  if not public.wb_is_mgr(p_id) then raise exception 'not allowed'; end if;
  update wb_events set cert_published = coalesce(p_on, false) where id = p_id;
end $$;

create or replace function public.wb_cert_pub_ids() returns setof bigint
language sql stable security definer set search_path = public set row_security = off as $$
  select e.id from wb_events e where e.cert_published
$$;

-- منع إصدار الشهادة قبل النشر (الغلاف حول الدالة الأصلية)
do $$ begin
  if to_regprocedure('public.wb_cert_base(bigint)') is null then
    alter function public.wb_cert(bigint) rename to wb_cert_base;
  end if;
end $$;
drop function if exists public.wb_cert(bigint);
create function public.wb_cert(p_id bigint)
returns table(full_name text, title text, speaker text, starts_at timestamptz, duration_min integer, minutes integer, org text, logo boolean, signer text, segs jsonb)
language plpgsql stable security definer set search_path = public set row_security = off as $$
begin
  if not coalesce((select cert_published from wb_events where id = p_id), false) then
    raise exception 'لم تُنشر شهادات الحضور لهذا الويبنار بعد.';
  end if;
  return query select * from public.wb_cert_base(p_id);
end $$;

revoke execute on function public.wb_certpub_get(bigint), public.wb_certpub_set(bigint, boolean), public.wb_cert_pub_ids(), public.wb_cert(bigint), public.wb_cert_base(bigint) from public, anon;
grant execute on function public.wb_certpub_get(bigint), public.wb_certpub_set(bigint, boolean), public.wb_cert_pub_ids(), public.wb_cert(bigint) to authenticated;
select 'ready' as status;
