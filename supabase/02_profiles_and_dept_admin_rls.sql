-- =============================================================================
-- 02_profiles_and_dept_admin_rls.sql
-- Super Admin Read-Only Tracking RLS & Organization Mapping
-- Run this FIRST in your Super Admin Supabase SQL Editor.
-- =============================================================================

-- 1. Extend public.organizations with department & FDW schema mapping
alter table public.organizations
  add column if not exists dept text check (dept in ('art', 'paper', 'writing')),
  add column if not exists fdw_schema text,
  add column if not exists description text;

-- 2. Extend public.profiles for Super Admin metadata
alter table public.profiles
  add column if not exists full_name text,
  add column if not exists two_factor_enabled boolean not null default false;

-- 3. Security helper function (SECURITY DEFINER avoids infinite RLS recursion)
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_super_admin = true
  );
$$;

-- 4. Enable RLS on core tables
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;

-- 5. PROFILES policies (Super Admin read/manage; users can read own row)
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_super_admin());

drop policy if exists "Super admins manage profiles" on public.profiles;
create policy "Super admins manage profiles"
  on public.profiles for update
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- 6. ORGANIZATIONS policies (Super Admin only)
drop policy if exists "super_admin reads orgs" on public.organizations;
drop policy if exists "Admins read organizations" on public.organizations;
drop policy if exists "Super admins manage organizations" on public.organizations;
create policy "Super admins manage organizations"
  on public.organizations for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- 7. PRODUCTS & ORDERS policies (Super Admin READ-ONLY tracking)
drop policy if exists "Super admins can read products" on public.products;
drop policy if exists "Admins read products" on public.products;
drop policy if exists "Dept admins insert own products" on public.products;
drop policy if exists "Dept admins update own products" on public.products;
drop policy if exists "Dept admins delete own products" on public.products;

create policy "Super admins read products"
  on public.products for select
  using (public.is_super_admin());

drop policy if exists "Super admins can read orders" on public.orders;
drop policy if exists "Admins read orders" on public.orders;
drop policy if exists "Admins update orders" on public.orders;

create policy "Super admins read orders"
  on public.orders for select
  using (public.is_super_admin());
