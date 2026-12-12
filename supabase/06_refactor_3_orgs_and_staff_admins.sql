-- =============================================================================
-- 06_refactor_3_orgs_and_staff_admins.sql
-- System-wide refactoring to ORG-1 (School Supplies), ORG-2 (Appliance Marketplace),
-- ORG-3 (Uniforms & Fabrics) + Staff RBAC, RLS isolation, and 3 Org Admin seeds.
-- Applied directly to project fhcklsosfgboqrjetdch.
-- =============================================================================

create schema if not exists private;
grant usage on schema private to authenticated;

-- 1. Refactor public.organizations
alter table public.organizations
  drop constraint if exists organizations_dept_check;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'organizations' and column_name = 'dept'
  ) then
    alter table public.organizations rename column dept to org_key;
  end if;
end $$;

update public.organizations
set
  org_code = case
    when slug = 'org-a' or org_code = 'ORG-1' or org_key = 'art' then 'ORG-1'
    when slug = 'org-b' or org_code = 'ORG-2' or org_key = 'paper' then 'ORG-2'
    when slug = 'org-c' or org_code = 'ORG-3' or org_key = 'writing' then 'ORG-3'
    else org_code
  end,
  org_key = case
    when slug = 'org-a' or org_code = 'ORG-1' or org_key = 'art' then 'org-1'
    when slug = 'org-b' or org_code = 'ORG-2' or org_key = 'paper' then 'org-2'
    when slug = 'org-c' or org_code = 'ORG-3' or org_key = 'writing' then 'org-3'
    else org_key
  end,
  name = case
    when slug = 'org-a' or org_code = 'ORG-1' or org_key = 'art' then 'School Supplies'
    when slug = 'org-b' or org_code = 'ORG-2' or org_key = 'paper' then 'Appliance Marketplace'
    when slug = 'org-c' or org_code = 'ORG-3' or org_key = 'writing' then 'Uniforms & Fabrics'
    else name
  end,
  description = case
    when slug = 'org-a' or org_code = 'ORG-1' or org_key = 'art' then 'School supplies, stationery, and educational retail'
    when slug = 'org-b' or org_code = 'ORG-2' or org_key = 'paper' then 'Home and commercial appliance marketplace'
    when slug = 'org-c' or org_code = 'ORG-3' or org_key = 'writing' then 'School uniforms, workwear, and textile fabrics'
    else description
  end;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'organizations_org_key_check'
      and conrelid = 'public.organizations'::regclass
  ) then
    alter table public.organizations
      add constraint organizations_org_key_check
      check (org_key in ('org-1', 'org-2', 'org-3'));
  end if;
end $$;

-- 2. Refactor public.products, public.orders, and public.customers (department -> organization)
drop index if exists public.idx_products_fts;
drop index if exists public.idx_orders_fts;
drop index if exists public.idx_customers_fts;

alter table public.products drop column if exists fts;
alter table public.orders drop column if exists fts;
alter table public.customers drop column if exists fts;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = 'department'
  ) then
    alter table public.products rename column department to organization;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'department'
  ) then
    alter table public.orders rename column department to organization;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'customers' and column_name = 'department'
  ) then
    alter table public.customers rename column department to organization;
  end if;
end $$;

alter table public.products add column if not exists org_code text;
alter table public.orders add column if not exists org_code text;

drop function if exists public.resolve_org_code(text, uuid, text);

create or replace function public.resolve_org_code(
  p_org_code text,
  p_organization_id uuid,
  p_organization text
)
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  v_code text;
  v_raw text;
begin
  v_raw := upper(trim(coalesce(p_org_code, '')));
  if v_raw in ('ORG-1', 'ORG1', 'ORG-A', '1', 'DEPT-1') then return 'ORG-1'; end if;
  if v_raw in ('ORG-2', 'ORG2', 'ORG-B', '2', 'DEPT-2') then return 'ORG-2'; end if;
  if v_raw in ('ORG-3', 'ORG3', 'ORG-C', '3', 'DEPT-3') then return 'ORG-3'; end if;

  if p_organization_id is not null then
    select org_code into v_code
    from public.organizations
    where id = p_organization_id
    limit 1;
    if v_code is not null then return v_code; end if;
  end if;

  v_raw := lower(trim(coalesce(p_organization, '')));
  if v_raw like '%appliance%' or v_raw like '%market%' or v_raw like '%paper%' or v_raw like '%bind%' or v_raw like '%org-b%' or v_raw like '%org-2%' or v_raw in ('2', 'dept-2') then
    return 'ORG-2';
  elsif v_raw like '%uniform%' or v_raw like '%fabric%' or v_raw like '%writ%' or v_raw like '%haven%' or v_raw like '%realty%' or v_raw like '%org-c%' or v_raw like '%org-3%' or v_raw in ('3', 'dept-3') then
    return 'ORG-3';
  elsif v_raw like '%school%' or v_raw like '%suppl%' or v_raw like '%art%' or v_raw like '%math%' or v_raw like '%org-a%' or v_raw like '%org-1%' or v_raw in ('1', 'dept-1') then
    return 'ORG-1';
  end if;

  return null;
end;
$$;

update public.products
set
  org_code = coalesce(public.resolve_org_code(org_code, null, organization), 'ORG-1'),
  organization = case coalesce(public.resolve_org_code(org_code, null, organization), 'ORG-1')
    when 'ORG-1' then 'School Supplies'
    when 'ORG-2' then 'Appliance Marketplace'
    when 'ORG-3' then 'Uniforms & Fabrics'
  end;

update public.orders
set
  org_code = coalesce(public.resolve_org_code(org_code, null, organization), 'ORG-1'),
  organization = case coalesce(public.resolve_org_code(org_code, null, organization), 'ORG-1')
    when 'ORG-1' then 'School Supplies'
    when 'ORG-2' then 'Appliance Marketplace'
    when 'ORG-3' then 'Uniforms & Fabrics'
  end;

update public.customers
set
  organization = case org_code
    when 'ORG-1' then 'School Supplies'
    when 'ORG-2' then 'Appliance Marketplace'
    when 'ORG-3' then 'Uniforms & Fabrics'
  end;

alter table public.products
  add column fts tsvector generated always as (
    to_tsvector(
      'english',
      coalesce(name, '') || ' ' ||
      coalesce(sku, '') || ' ' ||
      coalesce(category, '') || ' ' ||
      coalesce(organization, '') || ' ' ||
      coalesce(org_code, '')
    )
  ) stored;

alter table public.orders
  add column fts tsvector generated always as (
    to_tsvector(
      'english',
      coalesce(order_number, '') || ' ' ||
      coalesce(customer_name, '') || ' ' ||
      coalesce(customer_email, '') || ' ' ||
      coalesce(status, '') || ' ' ||
      coalesce(organization, '') || ' ' ||
      coalesce(org_code, '')
    )
  ) stored;

alter table public.customers
  add column fts tsvector generated always as (
    to_tsvector(
      'english',
      coalesce(customer_code, '') || ' ' ||
      coalesce(org_code, '') || ' ' ||
      coalesce(full_name, '') || ' ' ||
      coalesce(email, '') || ' ' ||
      coalesce(phone, '') || ' ' ||
      coalesce(address, '') || ' ' ||
      coalesce(organization, '') || ' ' ||
      coalesce(tier_status, '') || ' ' ||
      coalesce(notes, '')
    )
  ) stored;

create index if not exists idx_products_fts on public.products using gin(fts);
create index if not exists idx_orders_fts on public.orders using gin(fts);
create index if not exists idx_customers_fts on public.customers using gin(fts);
create index if not exists idx_products_org_code on public.products(org_code);
create index if not exists idx_orders_org_code on public.orders(org_code);

create or replace function public.trg_customers_before_insert()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_org_code text;
  v_org_id uuid;
  v_seq bigint;
begin
  v_org_code := public.resolve_org_code(NEW.org_code, NEW.organization_id, NEW.organization);
  if v_org_code is null then
    raise exception 'Strict organization tagging required: assign ORG-1, ORG-2, or ORG-3 before logging a customer.';
  end if;

  NEW.org_code := v_org_code;
  NEW.email := lower(trim(coalesce(NEW.email, '')));
  NEW.account_balance := round(coalesce(NEW.account_balance, 0.00), 2);

  if NEW.organization_id is null then
    select id into v_org_id
    from public.organizations
    where org_code = v_org_code
    limit 1;
    NEW.organization_id := v_org_id;
  end if;

  NEW.organization := case v_org_code
    when 'ORG-1' then 'School Supplies'
    when 'ORG-2' then 'Appliance Marketplace'
    when 'ORG-3' then 'Uniforms & Fabrics'
  end;

  if NEW.customer_code is null or trim(NEW.customer_code) = '' then
    v_seq := case v_org_code
      when 'ORG-1' then nextval('public.seq_org1_cust')
      when 'ORG-2' then nextval('public.seq_org2_cust')
      when 'ORG-3' then nextval('public.seq_org3_cust')
    end;
    NEW.customer_code := replace(v_org_code, '-', '') || '-CUST-' || lpad(v_seq::text, 4, '0');
  end if;

  return NEW;
end;
$$;

-- 3. Refactor public.settings store toggle columns
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='settings' and column_name='store_creative') then
    alter table public.settings rename column store_creative to store_org1;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='settings' and column_name='store_paper') then
    alter table public.settings rename column store_paper to store_org2;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='settings' and column_name='store_writing') then
    alter table public.settings rename column store_writing to store_org3;
  end if;
end $$;

-- 4. Refactor public.profiles for Super Admin, Org Admin, and Staff RBAC
alter table public.profiles
  drop constraint if exists profiles_role_check,
  drop constraint if exists profiles_dept_check;

alter table public.profiles
  add column if not exists username text,
  add column if not exists org_code text,
  add column if not exists status text not null default 'Active';

update public.profiles p
set
  org_code = case
    when coalesce(p.is_super_admin, false) then null
    else coalesce(p.org_code, public.resolve_org_code(null, p.organization_id, p.dept), 'ORG-1')
  end,
  role = case
    when coalesce(p.is_super_admin, false) or p.role = 'superadmin' then 'superadmin'
    when p.role = 'staff' then 'staff'
    else 'org_admin'
  end,
  username = coalesce(nullif(trim(p.username), ''), split_part(coalesce(p.email, ''), '@', 1)),
  full_name = case
    when lower(coalesce(p.email, '')) = 'janelledona3@gmail.com' and (p.full_name is null or trim(p.full_name) = '')
      then 'Janelle Dona'
    else coalesce(nullif(trim(p.full_name), ''), split_part(coalesce(p.email, ''), '@', 1))
  end;

alter table public.profiles drop column if exists dept;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_role_check' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('superadmin', 'org_admin', 'staff'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'profiles_org_code_check' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_org_code_check check (org_code in ('ORG-1', 'ORG-2', 'ORG-3'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'profiles_status_check' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_status_check check (status in ('Active', 'Suspended'));
  end if;
end $$;

create index if not exists idx_profiles_organization_id on public.profiles(organization_id);
create index if not exists idx_profiles_org_code on public.profiles(org_code);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_code text;
  v_org_id uuid;
  v_is_super boolean;
  v_role text;
begin
  v_is_super := coalesce((new.raw_user_meta_data->>'is_super_admin')::boolean, false);
  v_role := coalesce(
    new.raw_user_meta_data->>'role',
    case when v_is_super then 'superadmin' else 'org_admin' end
  );
  if v_role = 'deptadmin' then
    v_role := 'org_admin';
  end if;

  v_org_code := case
    when v_is_super then null
    else public.resolve_org_code(
      new.raw_user_meta_data->>'org_code',
      nullif(new.raw_user_meta_data->>'organization_id', '')::uuid,
      new.raw_user_meta_data->>'organization'
    )
  end;

  if v_org_code is not null then
    select id into v_org_id from public.organizations where org_code = v_org_code limit 1;
  end if;

  insert into public.profiles (
    id, email, full_name, username, is_super_admin, role, org_code, organization_id, status
  )
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    v_is_super,
    v_role,
    v_org_code,
    v_org_id,
    coalesce(new.raw_user_meta_data->>'status', 'Active')
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = coalesce(excluded.full_name, public.profiles.full_name),
    username = coalesce(excluded.username, public.profiles.username),
    is_super_admin = excluded.is_super_admin,
    role = excluded.role,
    org_code = excluded.org_code,
    organization_id = excluded.organization_id,
    status = excluded.status;

  return new;
end;
$$;

-- 5. RLS Policies for Super Admin + Org Admin Isolation
create or replace function private.current_user_org_scope()
returns table(org_id uuid, org_code text, user_role text, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.organization_id,
    p.org_code,
    p.role,
    (p.status = 'Active')
  from public.profiles p
  where p.id = (select auth.uid())
  limit 1;
$$;

grant execute on function private.current_user_org_scope() to authenticated;

drop policy if exists "Users read own profile" on public.profiles;
drop policy if exists "Super admins manage profiles" on public.profiles;
drop policy if exists "Super admins insert profiles" on public.profiles;
drop policy if exists "Super admins update profiles" on public.profiles;

create policy "Users read own profile"
  on public.profiles for select
  to authenticated
  using (((select auth.uid()) = id) or (select public.is_super_admin()));

create policy "Super admins insert profiles"
  on public.profiles for insert
  to authenticated
  with check ((select public.is_super_admin()));

create policy "Super admins update profiles"
  on public.profiles for update
  to authenticated
  using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));

grant select, insert, update on public.profiles to authenticated;

drop policy if exists "Super admins manage customers" on public.customers;
drop policy if exists "Admins manage scoped customers" on public.customers;
create policy "Admins manage scoped customers"
  on public.customers for all
  to authenticated
  using (
    (select public.is_super_admin())
    or exists (
      select 1 from private.current_user_org_scope() s
      where s.is_active
        and s.user_role in ('org_admin', 'staff')
        and (customers.organization_id = s.org_id or customers.org_code = s.org_code)
    )
  )
  with check (
    (select public.is_super_admin())
    or exists (
      select 1 from private.current_user_org_scope() s
      where s.is_active
        and s.user_role in ('org_admin', 'staff')
        and (customers.organization_id = s.org_id or customers.org_code = s.org_code)
    )
  );

drop policy if exists "Super admins read transactions" on public.transactions;
drop policy if exists "Super admins insert transactions" on public.transactions;
drop policy if exists "Admins read scoped transactions" on public.transactions;
drop policy if exists "Admins insert scoped transactions" on public.transactions;

create policy "Admins read scoped transactions"
  on public.transactions for select
  to authenticated
  using (
    (select public.is_super_admin())
    or exists (
      select 1 from private.current_user_org_scope() s
      where s.is_active
        and s.user_role in ('org_admin', 'staff')
        and (transactions.organization_id = s.org_id or transactions.org_code = s.org_code)
    )
  );

create policy "Admins insert scoped transactions"
  on public.transactions for insert
  to authenticated
  with check (
    (select public.is_super_admin())
    or exists (
      select 1 from private.current_user_org_scope() s
      where s.is_active
        and s.user_role in ('org_admin', 'staff')
        and (transactions.organization_id = s.org_id or transactions.org_code = s.org_code)
    )
  );

-- 6. Seed the 3 Organization Admins cleanly
do $$
declare
  v_admin record;
  v_user_id uuid;
  v_org_id uuid;
  v_pw_hash text;
begin
  select extensions.crypt('OrgAdmin#2026!', extensions.gen_salt('bf')) into v_pw_hash;

  for v_admin in
    select * from (
      values
        ('abigail.reyes@schoolsupplies.local', 'Abigail Reyes', 'abigail.reyes', 'org_admin', 'ORG-1'),
        ('precious.gaje@appliancemarketplace.local', 'Precious Gaje', 'precious.gaje', 'org_admin', 'ORG-2'),
        ('axel.villanueva@uniformsfabrics.local', 'Axel D. Villanueva', 'axel.villanueva', 'org_admin', 'ORG-3')
    ) as t(email, full_name, username, role, org_code)
  loop
    select id into v_org_id
    from public.organizations
    where org_code = v_admin.org_code
    limit 1;

    select id into v_user_id
    from auth.users
    where lower(email) = lower(v_admin.email)
    limit 1;

    if v_user_id is null then
      v_user_id := gen_random_uuid();
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      ) values (
        '00000000-0000-0000-0000-000000000000',
        v_user_id, 'authenticated', 'authenticated', v_admin.email, v_pw_hash, now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object(
          'full_name', v_admin.full_name,
          'username', v_admin.username,
          'role', v_admin.role,
          'org_code', v_admin.org_code,
          'organization_id', v_org_id,
          'is_super_admin', false,
          'status', 'Active'
        ),
        now(), now(), '', '', '', ''
      );

      insert into auth.identities (
        id, user_id, provider_id, identity_data, provider, created_at, updated_at
      ) values (
        gen_random_uuid(), v_user_id, v_user_id::text,
        jsonb_build_object('sub', v_user_id::text, 'email', v_admin.email),
        'email', now(), now()
      );
    end if;

    insert into public.profiles (
      id, email, full_name, username, is_super_admin, role, org_code, organization_id, status
    )
    values (
      v_user_id, v_admin.email, v_admin.full_name, v_admin.username,
      false, v_admin.role, v_admin.org_code, v_org_id, 'Active'
    )
    on conflict (id) do update set
      email = excluded.email,
      full_name = excluded.full_name,
      username = excluded.username,
      is_super_admin = false,
      role = excluded.role,
      org_code = excluded.org_code,
      organization_id = excluded.organization_id,
      status = excluded.status;
  end loop;
end $$;
