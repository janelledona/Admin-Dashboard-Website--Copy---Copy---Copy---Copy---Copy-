-- =============================================================================
-- 03_operational_tables_and_notifications.sql
-- Operational tables for AdminTools (Procurement, Returns, Promotions, Audit)
-- and persistent Notifications + Settings RLS hardening.
-- =============================================================================

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact text not null default '—',
  email text not null default '—',
  phone text not null default '—',
  address text not null default '—',
  lead_time_days integer not null default 3,
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  created_at timestamptz not null default now()
);

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text unique not null,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  supplier_name text not null,
  date text not null default to_char(now(), 'YYYY-MM-DD'),
  status text not null default 'Draft' check (status in ('Draft', 'Ordered', 'Received', 'Cancelled')),
  total numeric not null default 0,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor text not null default 'Super Admin',
  action text not null,
  entity text not null,
  details text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_purchase_orders_supplier_id on public.purchase_orders(supplier_id);
create index if not exists idx_purchase_orders_created_at on public.purchase_orders(created_at desc);
create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_notifications_created_at on public.notifications(created_at desc);
create index if not exists idx_returns_created_at on public.returns(created_at desc);

alter table public.suppliers enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "Super admins manage suppliers" on public.suppliers;
create policy "Super admins manage suppliers"
  on public.suppliers for all
  to authenticated
  using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));

drop policy if exists "Super admins manage purchase orders" on public.purchase_orders;
create policy "Super admins manage purchase orders"
  on public.purchase_orders for all
  to authenticated
  using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));

drop policy if exists "Super admins manage audit logs" on public.audit_logs;
create policy "Super admins manage audit logs"
  on public.audit_logs for all
  to authenticated
  using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));
