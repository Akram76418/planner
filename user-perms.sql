-- منح صلاحيات إضافية لحساب موظف/أكاديمي دون ترقيته إلى مسؤول.
-- شغّله بعد subadmin.sql وبقية الملفات (ويُفضَّل بعد scope-owner.sql). لا تشغّله وقت اختبار جارٍ.
-- المفاتيح القابلة للمنح: book (حجز المحاضرات) ex (اختبارات) wb (ويبنار) rs (أبحاث) iv (مقابلات)
-- صاحب الحساب يرى وينفّذ على ما أنشأه هو فقط (نظام العزل scope-owner/booking-owner يبقى كما هو).

do $$ begin
  if to_regclass('public.admin_perms') is null then raise exception 'شغّل subadmin.sql أولاً'; end if;
end $$;

create table if not exists public.user_perms (
  user_id uuid primary key references auth.users(id) on delete cascade,
  perms jsonb not null default '{}'::jsonb,
  updated_by uuid, updated_at timestamptz not null default now());
alter table public.user_perms enable row level security;
revoke all on public.user_perms from anon, authenticated;

create or replace function public.admin_can(k text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when public.current_user_role() = 'admin' then (
      not exists (select 1 from public.admin_perms where user_id = auth.uid())
      or (k <> 'main' and coalesce((select (perms ->> k)::boolean from public.admin_perms where user_id = auth.uid()), false)))
    when public.current_user_role() in ('staff','professor') then
      k in ('book','ex','wb','rs','iv','sales')
      and coalesce((select (perms ->> k)::boolean from public.user_perms where user_id = auth.uid()), false)
    else false end;
$$;
grant execute on function public.admin_can(text) to authenticated;

create or replace function public.comm_my_perms() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when public.current_user_role() = 'admin' then
      case when exists (select 1 from public.admin_perms where user_id = auth.uid())
        then jsonb_build_object('main', false, 'perms', (select perms from public.admin_perms where user_id = auth.uid()))
        else jsonb_build_object('main', true) end
    when exists (select 1 from public.user_perms where user_id = auth.uid())
      then jsonb_build_object('main', false, 'user', true, 'perms', (select perms from public.user_perms where user_id = auth.uid()))
    else null end;
$$;
grant execute on function public.comm_my_perms() to authenticated;

create or replace function public.comm_list_user_perms() returns table(id uuid, full_name text, role text, perms jsonb)
language plpgsql stable security definer set search_path = public set row_security = off as $$
begin
  if not public.admin_can('main') then raise exception 'main admin only'; end if;
  return query select p.id, p.full_name, p.role::text, coalesce(u.perms, '{}'::jsonb)
    from profiles p left join user_perms u on u.user_id = p.id
    where p.role::text in ('staff','professor') order by p.full_name;
end $$;

create or replace function public.comm_set_user_perms(p_user uuid, p_perms jsonb) returns void
language plpgsql security definer set search_path = public set row_security = off as $$
declare k text; clean jsonb := '{}'::jsonb;
begin
  if not public.admin_can('main') then raise exception 'main admin only'; end if;
  if not exists (select 1 from profiles where id = p_user and role::text in ('staff','professor')) then raise exception 'not staff'; end if;
  foreach k in array array['book','ex','wb','rs','iv','sales'] loop
    if coalesce((p_perms ->> k)::boolean, false) then clean := clean || jsonb_build_object(k, true); end if;
  end loop;
  if clean = '{}'::jsonb then delete from user_perms where user_id = p_user;
  else insert into user_perms (user_id, perms, updated_by) values (p_user, clean, auth.uid())
    on conflict (user_id) do update set perms = clean, updated_by = auth.uid(), updated_at = now(); end if;
end $$;

revoke execute on function public.comm_list_user_perms(), public.comm_set_user_perms(uuid, jsonb) from public, anon;
grant execute on function public.comm_list_user_perms(), public.comm_set_user_perms(uuid, jsonb) to authenticated;
select 'ready' as status;
