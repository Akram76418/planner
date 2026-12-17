-- المبيعات (توصيل خضار وفواكه): حسابات يومية لكل مستخدم مصرَّح له، وخاصة به وحده.
-- شغّله بعد user-perms.sql. شغّله خارج أوقات الاختبارات. آمن للتكرار.
-- الصلاحية: المفتاح 'sales' (المسؤول الرئيسي يملكه تلقائياً؛ وغيره يمنحه المسؤول الرئيسي من «صلاحيات الحسابات»).
do $$ begin
  if to_regclass('public.user_perms') is null then raise exception 'شغّل user-perms.sql أولاً'; end if;
end $$;

create table if not exists public.sales_orders (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null default current_date,
  customer text not null check (length(trim(customer)) between 1 and 120),
  fee numeric(12,2) not null default 0 check (fee >= 0),       -- الزيادة/أجرة التوصيل
  paid numeric(12,2) not null default 0 check (paid >= 0),     -- المقبوض
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now()
);
create table if not exists public.sales_lines (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.sales_orders(id) on delete cascade,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item text not null check (length(trim(item)) between 1 and 80),
  qty numeric(12,3) not null check (qty > 0),
  unit text not null default 'كغم' check (length(unit) <= 20),
  price numeric(12,2) not null default 0 check (price >= 0)    -- سعر الوحدة
);
create index if not exists sales_orders_owner_day on public.sales_orders (owner, day desc);
create index if not exists sales_lines_order on public.sales_lines (order_id);
alter table public.sales_orders enable row level security;
alter table public.sales_lines enable row level security;
revoke all on public.sales_orders, public.sales_lines from anon;

-- منح/سحب الصلاحية للحسابات العادية (يشمل المفتاح الجديد)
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
revoke execute on function public.comm_set_user_perms(uuid, jsonb) from public, anon;
grant execute on function public.comm_set_user_perms(uuid, jsonb) to authenticated;

drop policy if exists "sales ord all" on public.sales_orders;
drop policy if exists "sales line all" on public.sales_lines;
create policy "sales ord all" on public.sales_orders for all to authenticated
  using (owner = auth.uid() and public.admin_can('sales'))
  with check (owner = auth.uid() and public.admin_can('sales'));
create policy "sales line all" on public.sales_lines for all to authenticated
  using (owner = auth.uid() and public.admin_can('sales'))
  with check (owner = auth.uid() and public.admin_can('sales')
              and exists (select 1 from public.sales_orders o where o.id = order_id and o.owner = auth.uid()));
grant select, insert, update, delete on public.sales_orders, public.sales_lines to authenticated;
select 'ready' as status;
