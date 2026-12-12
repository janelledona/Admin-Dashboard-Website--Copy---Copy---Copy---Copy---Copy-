-- =============================================================================
-- 04_customers_cost_and_fts.sql
-- Real customers table, product/order cost columns for actual profit,
-- and PostgreSQL full-text search (tsvector + GIN indexes).
-- Applied directly to project fhcklsosfgboqrjetdch.
-- =============================================================================

alter table public.products
  add column if not exists cost numeric not null default 0;

alter table public.orders
  add column if not exists cost_total numeric not null default 0;

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  department text,
  full_name text not null,
  email text unique not null,
  phone text,
  address text,
  created_at timestamptz not null default now()
);

alter table public.products
  add column if not exists fts tsvector generated always as (
    to_tsvector(
      'english',
      coalesce(name, '') || ' ' ||
      coalesce(sku, '') || ' ' ||
      coalesce(category, '') || ' ' ||
      coalesce(department, '')
    )
  ) stored;

alter table public.orders
  add column if not exists fts tsvector generated always as (
    to_tsvector(
      'english',
      coalesce(order_number, '') || ' ' ||
      coalesce(customer_name, '') || ' ' ||
      coalesce(customer_email, '') || ' ' ||
      coalesce(status, '') || ' ' ||
      coalesce(department, '')
    )
  ) stored;

alter table public.customers
  add column if not exists fts tsvector generated always as (
    to_tsvector(
      'english',
      coalesce(full_name, '') || ' ' ||
      coalesce(email, '') || ' ' ||
      coalesce(phone, '') || ' ' ||
      coalesce(address, '') || ' ' ||
      coalesce(department, '')
    )
  ) stored;

create index if not exists idx_products_fts on public.products using gin(fts);
create index if not exists idx_orders_fts on public.orders using gin(fts);
create index if not exists idx_customers_fts on public.customers using gin(fts);
create index if not exists idx_customers_org_id on public.customers(organization_id);
create index if not exists idx_customers_created_at on public.customers(created_at desc);

alter table public.customers enable row level security;

drop policy if exists "Super admins manage customers" on public.customers;
create policy "Super admins manage customers"
  on public.customers for all
  to authenticated
  using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));

grant select, insert, update, delete on public.customers to authenticated;
