-- =============================================================================
-- 01_fdw_and_federated_rpcs.sql
-- Super Admin Read-Only Postgres FDW Setup + Secure SECURITY DEFINER RPCs
-- Run this SECOND (after 02_profiles_and_dept_admin_rls.sql).
-- =============================================================================

-- 1. Enable postgres_fdw in the Super Admin central database
create extension if not exists postgres_fdw;

-- 2. Create private local schemas to hold imported foreign tables
create schema if not exists org_1_data;
create schema if not exists org_2_data;
create schema if not exists org_3_data;

-- Lock down direct API access to private FDW schemas
revoke all on schema org_1_data from public, anon, authenticated;
revoke all on schema org_2_data from public, anon, authenticated;
revoke all on schema org_3_data from public, anon, authenticated;

-- Remove old write RPCs if previously created
drop function if exists public.upsert_org_product(text, uuid, text, text, numeric, integer, text, text);
drop function if exists public.delete_org_product(text, uuid);
drop function if exists public.update_org_order_status(text, uuid, text);

-- =============================================================================
-- 3. CONNECT ORG 1, ORG 2, ORG 3 VIA postgres_fdw (READ-ONLY TRACKING)
--    Fill in each org's Session Pooler host, 20-char project ref, and DB password.
-- =============================================================================
/*
-- ---------- ORG 1 ----------
create server if not exists org_1_server
  foreign data wrapper postgres_fdw
  options (
    host 'aws-0-ap-northeast-2.pooler.supabase.com',
    port '5432',
    dbname 'postgres'
  );

create user mapping if not exists for postgres
  server org_1_server
  options (
    user 'postgres.REPLACE_WITH_20_CHAR_ORG1_REF',
    password 'REPLACE_WITH_ORG1_DB_PASSWORD'
  );

import foreign schema public
  limit to (products, orders)
  from server org_1_server
  into org_1_data;
*/

-- =============================================================================
-- 4. SECURE READ-ONLY FEDERATED RPC FUNCTIONS (SUPER ADMIN ONLY)
-- =============================================================================

create or replace function public.get_federated_products(p_org_slug text default 'all')
returns table (
  id text,
  name text,
  sku text,
  price numeric,
  stock integer,
  category text,
  department text,
  image_url text,
  org_slug text,
  source text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org record;
  v_has_foreign boolean := false;
begin
  if not public.is_super_admin() then
    raise exception 'Super Admin access required';
  end if;

  for v_org in
    select o.slug, o.dept, o.fdw_schema
    from public.organizations o
    where o.fdw_schema is not null
      and (p_org_slug = 'all' or o.slug = p_org_slug or o.dept = p_org_slug)
  loop
    if to_regclass(format('%I.products', v_org.fdw_schema)) is not null then
      v_has_foreign := true;
      return query execute format(
        'select
           p.id::text,
           p.name::text,
           p.sku::text,
           coalesce(p.price, 0)::numeric,
           coalesce(p.stock, 0)::integer,
           coalesce(p.category, ''General'')::text,
           coalesce(p.department, %L)::text,
           p.image_url::text,
           %L::text as org_slug,
           ''federated''::text as source,
           p.created_at
         from %I.products p
         order by p.created_at desc nulls last',
        coalesce(v_org.dept, 'art'),
        v_org.slug,
        v_org.fdw_schema
      );
    end if;
  end loop;

  if not v_has_foreign then
    return query
    select
      p.id::text,
      p.name::text,
      p.sku::text,
      coalesce(p.price, 0)::numeric,
      coalesce(p.stock, 0)::integer,
      coalesce(p.category, 'General')::text,
      coalesce(p.department, 'art')::text,
      p.image_url::text,
      coalesce(
        (select o.slug from public.organizations o where o.dept = lower(p.department) limit 1),
        lower(coalesce(p.department, 'central'))
      )::text as org_slug,
      'central'::text as source,
      p.created_at
    from public.products p
    where (
      p_org_slug = 'all'
      or lower(coalesce(p.department, '')) = lower(p_org_slug)
      or exists (
        select 1 from public.organizations o
        where o.slug = p_org_slug
          and (
            lower(coalesce(p.department, '')) = lower(coalesce(o.dept, ''))
            or lower(coalesce(p.department, '')) like '%' || lower(coalesce(o.dept, '')) || '%'
          )
      )
    )
    order by p.created_at desc nulls last;
  end if;
end;
$$;

create or replace function public.get_federated_orders(p_org_slug text default 'all')
returns table (
  id text,
  order_number text,
  customer_name text,
  customer_email text,
  total numeric,
  status text,
  department text,
  order_date text,
  org_slug text,
  source text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org record;
  v_has_foreign boolean := false;
begin
  if not public.is_super_admin() then
    raise exception 'Super Admin access required';
  end if;

  for v_org in
    select o.slug, o.dept, o.fdw_schema
    from public.organizations o
    where o.fdw_schema is not null
      and (p_org_slug = 'all' or o.slug = p_org_slug or o.dept = p_org_slug)
  loop
    if to_regclass(format('%I.orders', v_org.fdw_schema)) is not null then
      v_has_foreign := true;
      return query execute format(
        'select
           o.id::text,
           coalesce(o.order_number, o.id::text)::text,
           coalesce(o.customer_name, ''Unknown'')::text,
           coalesce(o.customer_email, '''')::text,
           coalesce(o.total, 0)::numeric,
           coalesce(o.status, ''Processing'')::text,
           coalesce(o.department, %L)::text,
           coalesce(o.date, to_char(o.created_at, ''YYYY-MM-DD''))::text,
           %L::text as org_slug,
           ''federated''::text as source,
           o.created_at
         from %I.orders o
         order by o.created_at desc nulls last',
        coalesce(v_org.dept, 'art'),
        v_org.slug,
        v_org.fdw_schema
      );
    end if;
  end loop;

  if not v_has_foreign then
    return query
    select
      o.id::text,
      coalesce(o.order_number, o.id::text)::text,
      coalesce(o.customer_name, 'Unknown')::text,
      coalesce(o.customer_email, '')::text,
      coalesce(o.total, 0)::numeric,
      coalesce(o.status, 'Processing')::text,
      coalesce(o.department, 'art')::text,
      coalesce(o.date, to_char(o.created_at, 'YYYY-MM-DD'))::text,
      coalesce(
        (select org.slug from public.organizations org where org.dept = lower(o.department) limit 1),
        lower(coalesce(o.department, 'central'))
      )::text as org_slug,
      'central'::text as source,
      o.created_at
    from public.orders o
    where (
      p_org_slug = 'all'
      or lower(coalesce(o.department, '')) = lower(p_org_slug)
      or exists (
        select 1 from public.organizations org
        where org.slug = p_org_slug
          and (
            lower(coalesce(o.department, '')) = lower(coalesce(org.dept, ''))
            or lower(coalesce(o.department, '')) like '%' || lower(coalesce(org.dept, '')) || '%'
          )
      )
    )
    order by o.created_at desc nulls last;
  end if;
end;
$$;

revoke all on function public.get_federated_products(text) from public, anon;
revoke all on function public.get_federated_orders(text) from public, anon;

grant execute on function public.get_federated_products(text) to authenticated;
grant execute on function public.get_federated_orders(text) to authenticated;
