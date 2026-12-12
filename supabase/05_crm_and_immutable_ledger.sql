-- =============================================================================
-- 05_crm_and_immutable_ledger.sql
-- Multi-Organization CRM & Immutable Transaction Ledger
-- Applied directly to project fhcklsosfgboqrjetdch.
-- =============================================================================

-- 1. Map organizations to strict ORG-1 / ORG-2 / ORG-3 tags
alter table public.organizations
  add column if not exists org_code text;

update public.organizations
set org_code = case
  when slug = 'org-a' or dept = 'art' then 'ORG-1'
  when slug = 'org-b' or dept = 'paper' then 'ORG-2'
  when slug = 'org-c' or dept = 'writing' then 'ORG-3'
  else org_code
end
where org_code is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'organizations_org_code_check'
      and conrelid = 'public.organizations'::regclass
  ) then
    alter table public.organizations
      add constraint organizations_org_code_check
      check (org_code in ('ORG-1', 'ORG-2', 'ORG-3'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'organizations_org_code_unique'
      and conrelid = 'public.organizations'::regclass
  ) then
    alter table public.organizations
      add constraint organizations_org_code_unique unique (org_code);
  end if;
end $$;

-- 2. Per-org sequences for Customer IDs: ORG1-CUST-0001
create sequence if not exists public.seq_org1_cust start 1;
create sequence if not exists public.seq_org2_cust start 1;
create sequence if not exists public.seq_org3_cust start 1;

grant usage, select on sequence public.seq_org1_cust to authenticated;
grant usage, select on sequence public.seq_org2_cust to authenticated;
grant usage, select on sequence public.seq_org3_cust to authenticated;

-- 3. Upgrade public.customers with strict org tagging, CRM fields, and balance
alter table public.customers
  add column if not exists org_code text,
  add column if not exists customer_code text,
  add column if not exists tier_status text not null default 'Active',
  add column if not exists account_balance numeric(12,2) not null default 0.00,
  add column if not exists notes text;

-- Helper to normalize org tags (ORG-1 / ORG-2 / ORG-3)
create or replace function public.resolve_org_code(
  p_org_code text,
  p_organization_id uuid,
  p_department text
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
  if v_raw in ('ORG-1', 'ORG1', 'ORG-A') then return 'ORG-1'; end if;
  if v_raw in ('ORG-2', 'ORG2', 'ORG-B') then return 'ORG-2'; end if;
  if v_raw in ('ORG-3', 'ORG3', 'ORG-C') then return 'ORG-3'; end if;

  if p_organization_id is not null then
    select org_code into v_code
    from public.organizations
    where id = p_organization_id
    limit 1;
    if v_code is not null then return v_code; end if;
  end if;

  v_raw := lower(trim(coalesce(p_department, '')));
  if v_raw like '%paper%' or v_raw like '%bind%' or v_raw like '%org-b%' or v_raw like '%org-2%' then
    return 'ORG-2';
  elsif v_raw like '%writ%' or v_raw like '%haven%' or v_raw like '%realty%' or v_raw like '%org-c%' or v_raw like '%org-3%' then
    return 'ORG-3';
  elsif v_raw like '%art%' or v_raw like '%math%' or v_raw like '%org-a%' or v_raw like '%org-1%' then
    return 'ORG-1';
  end if;

  return null;
end;
$$;

-- Backfill existing customers with org_code, organization_id, normalized email, and customer_code
update public.customers c
set
  org_code = coalesce(c.org_code, public.resolve_org_code(c.org_code, c.organization_id, c.department), 'ORG-1'),
  email = lower(trim(c.email));

update public.customers c
set organization_id = o.id
from public.organizations o
where o.org_code = c.org_code
  and c.organization_id is null;

with numbered as (
  select
    id,
    org_code,
    row_number() over (partition by org_code order by created_at asc, id asc) as rn
  from public.customers
  where customer_code is null
)
update public.customers c
set customer_code = replace(n.org_code, '-', '') || '-CUST-' || lpad(n.rn::text, 4, '0')
from numbered n
where c.id = n.id;

-- Advance per-org sequences past any backfilled rows
do $$
declare
  v_max1 bigint;
  v_max2 bigint;
  v_max3 bigint;
begin
  select coalesce(max(substring(customer_code from '[0-9]+$')::bigint), 0) into v_max1 from public.customers where org_code = 'ORG-1';
  select coalesce(max(substring(customer_code from '[0-9]+$')::bigint), 0) into v_max2 from public.customers where org_code = 'ORG-2';
  select coalesce(max(substring(customer_code from '[0-9]+$')::bigint), 0) into v_max3 from public.customers where org_code = 'ORG-3';
  if v_max1 > 0 then perform setval('public.seq_org1_cust', v_max1, true); end if;
  if v_max2 > 0 then perform setval('public.seq_org2_cust', v_max2, true); end if;
  if v_max3 > 0 then perform setval('public.seq_org3_cust', v_max3, true); end if;
end $$;

alter table public.customers
  alter column org_code set not null,
  alter column customer_code set not null;

-- Replace global unique(email) with per-org isolated unique(org_code, email) + constraints
alter table public.customers
  drop constraint if exists customers_email_key;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'customers_org_code_check'
      and conrelid = 'public.customers'::regclass
  ) then
    alter table public.customers
      add constraint customers_org_code_check
      check (org_code in ('ORG-1', 'ORG-2', 'ORG-3'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'customers_tier_status_check'
      and conrelid = 'public.customers'::regclass
  ) then
    alter table public.customers
      add constraint customers_tier_status_check
      check (tier_status in ('Active', 'VIP', 'Inactive', 'Flagged'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'customers_customer_code_unique'
      and conrelid = 'public.customers'::regclass
  ) then
    alter table public.customers
      add constraint customers_customer_code_unique unique (customer_code);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'customers_org_email_unique'
      and conrelid = 'public.customers'::regclass
  ) then
    alter table public.customers
      add constraint customers_org_email_unique unique (org_code, email);
  end if;
end $$;

-- Rebuild customers FTS column to index customer_code, org_code, tier_status & notes
drop index if exists public.idx_customers_fts;
alter table public.customers drop column if exists fts;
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
      coalesce(department, '') || ' ' ||
      coalesce(tier_status, '') || ' ' ||
      coalesce(notes, '')
    )
  ) stored;

create index if not exists idx_customers_fts on public.customers using gin(fts);
create index if not exists idx_customers_org_code on public.customers(org_code);
create index if not exists idx_customers_tier_status on public.customers(tier_status);

-- Trigger: enforce org tagging and auto-assign ORG#-CUST-0001 on customer insert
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
  v_org_code := public.resolve_org_code(NEW.org_code, NEW.organization_id, NEW.department);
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

  if NEW.department is null or trim(NEW.department) = '' then
    NEW.department := case v_org_code
      when 'ORG-1' then 'Art & Math'
      when 'ORG-2' then 'Paper & Binding'
      when 'ORG-3' then 'Writing'
    end;
  end if;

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

drop trigger if exists customers_before_insert on public.customers;
create trigger customers_before_insert
  before insert on public.customers
  for each row
  execute function public.trg_customers_before_insert();

-- 4. Atomic daily sequence counter for Transaction IDs: ORG#-TXN-YYYYMMDD-0001
create table if not exists public.txn_daily_counters (
  org_code text not null check (org_code in ('ORG-1', 'ORG-2', 'ORG-3')),
  txn_date date not null,
  last_seq integer not null default 0,
  primary key (org_code, txn_date)
);

alter table public.txn_daily_counters enable row level security;

drop policy if exists "Super admins manage txn counters" on public.txn_daily_counters;
create policy "Super admins manage txn counters"
  on public.txn_daily_counters for all
  to authenticated
  using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));

grant select, insert, update on public.txn_daily_counters to authenticated;

-- 5. Immutable Transaction Ledger (public.transactions)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  transaction_code text unique not null,
  occurred_at timestamptz not null default now(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  org_code text not null check (org_code in ('ORG-1', 'ORG-2', 'ORG-3')),
  customer_id uuid not null references public.customers(id) on delete restrict,
  customer_code text not null,
  customer_name text not null,
  type text not null check (type in ('Sale', 'Payment', 'Refund', 'Credit', 'Adjustment', 'Subscription')),
  description text not null,
  amount numeric(12,2) not null,
  currency text not null default 'PHP' check (currency in ('PHP', 'USD')),
  payment_method text not null check (payment_method in ('Cash', 'Bank Transfer', 'Credit Card', 'E-Wallet', 'Other')),
  status text not null default 'Completed' check (status in ('Completed', 'Pending', 'Failed', 'Disputed')),
  reference_no text,
  related_transaction_id uuid references public.transactions(id) on delete restrict,
  notes text,
  created_at timestamptz not null default now(),
  constraint transactions_refund_nonpositive check (type <> 'Refund' or amount <= 0)
);

alter table public.transactions
  add column if not exists fts tsvector generated always as (
    to_tsvector(
      'english',
      coalesce(transaction_code, '') || ' ' ||
      coalesce(org_code, '') || ' ' ||
      coalesce(customer_code, '') || ' ' ||
      coalesce(customer_name, '') || ' ' ||
      coalesce(type, '') || ' ' ||
      coalesce(description, '') || ' ' ||
      coalesce(payment_method, '') || ' ' ||
      coalesce(status, '') || ' ' ||
      coalesce(reference_no, '')
    )
  ) stored;

create index if not exists idx_transactions_org_occurred on public.transactions(org_code, occurred_at desc);
create index if not exists idx_transactions_organization_id on public.transactions(organization_id);
create index if not exists idx_transactions_customer_id on public.transactions(customer_id, occurred_at desc);
create index if not exists idx_transactions_related_id on public.transactions(related_transaction_id);
create index if not exists idx_transactions_status on public.transactions(status);
create index if not exists idx_transactions_fts on public.transactions using gin(fts);

-- Trigger: validate customer/org isolation, round to 2dp, assign ORG#-TXN-YYYYMMDD-0001
create or replace function public.trg_transactions_before_insert()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_cust record;
  v_org_id uuid;
  v_rel_org text;
  v_day date;
  v_seq integer;
begin
  if NEW.customer_id is null then
    raise exception 'A valid customer_id is required to log a transaction.';
  end if;

  select id, org_code, organization_id, customer_code, full_name
    into v_cust
  from public.customers
  where id = NEW.customer_id;

  if not found then
    raise exception 'Customer % does not exist.', NEW.customer_id;
  end if;

  if NEW.org_code is not null and upper(trim(NEW.org_code)) <> v_cust.org_code then
    raise exception 'Data isolation violation: customer % belongs to %, cannot log under %.',
      v_cust.customer_code, v_cust.org_code, NEW.org_code;
  end if;

  NEW.org_code := v_cust.org_code;
  NEW.customer_code := v_cust.customer_code;
  NEW.customer_name := v_cust.full_name;
  NEW.occurred_at := coalesce(NEW.occurred_at, now());
  NEW.amount := round(NEW.amount, 2);

  if NEW.organization_id is null then
    v_org_id := v_cust.organization_id;
    if v_org_id is null then
      select id into v_org_id from public.organizations where org_code = v_cust.org_code limit 1;
    end if;
    NEW.organization_id := v_org_id;
  end if;

  if NEW.related_transaction_id is not null then
    select org_code into v_rel_org
    from public.transactions
    where id = NEW.related_transaction_id;

    if not found then
      raise exception 'Referenced transaction % does not exist.', NEW.related_transaction_id;
    end if;

    if v_rel_org <> NEW.org_code then
      raise exception 'Data isolation violation: referenced transaction belongs to %, expected %.',
        v_rel_org, NEW.org_code;
    end if;
  end if;

  if NEW.transaction_code is null or trim(NEW.transaction_code) = '' then
    v_day := (NEW.occurred_at at time zone 'Asia/Manila')::date;
    insert into public.txn_daily_counters (org_code, txn_date, last_seq)
    values (NEW.org_code, v_day, 1)
    on conflict (org_code, txn_date)
    do update set last_seq = public.txn_daily_counters.last_seq + 1
    returning last_seq into v_seq;

    NEW.transaction_code :=
      replace(NEW.org_code, '-', '') ||
      '-TXN-' ||
      to_char(v_day, 'YYYYMMDD') ||
      '-' ||
      lpad(v_seq::text, 4, '0');
  end if;

  return NEW;
end;
$$;

drop trigger if exists transactions_before_insert on public.transactions;
create trigger transactions_before_insert
  before insert on public.transactions
  for each row
  execute function public.trg_transactions_before_insert();

-- Trigger: enforce strict immutability (no UPDATE or DELETE allowed)
create or replace function public.trg_transactions_immutable()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Immutable ledger violation: transactions cannot be modified or deleted. Log a new offsetting Refund or Adjustment referencing the original transaction.'
    using errcode = '42501';
end;
$$;

drop trigger if exists transactions_immutable on public.transactions;
create trigger transactions_immutable
  before update or delete on public.transactions
  for each row
  execute function public.trg_transactions_immutable();

-- Trigger: update customer balance + record immutable audit log after insert
create or replace function public.trg_transactions_after_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if NEW.status = 'Completed' then
    update public.customers
    set account_balance = round(account_balance + NEW.amount, 2)
    where id = NEW.customer_id;
  end if;

  insert into public.audit_logs (actor, action, entity, details)
  values (
    'Ledger Engine',
    'LEDGER_' || upper(NEW.type),
    NEW.transaction_code,
    format(
      '%s | %s (%s) | %s %s | Status: %s | Method: %s%s',
      NEW.org_code,
      NEW.customer_name,
      NEW.customer_code,
      NEW.currency,
      to_char(NEW.amount, 'FM999999990.00'),
      NEW.status,
      NEW.payment_method,
      case when NEW.reference_no is not null then ' | Ref: ' || NEW.reference_no else '' end
    )
  );

  return NEW;
end;
$$;

drop trigger if exists transactions_after_insert on public.transactions;
create trigger transactions_after_insert
  after insert on public.transactions
  for each row
  execute function public.trg_transactions_after_insert();

-- Least privilege + RLS on public.transactions (append-only for Super Admin)
alter table public.transactions enable row level security;

revoke all on public.transactions from public, anon, authenticated;
grant select, insert on public.transactions to authenticated;
grant select, insert on public.transactions to service_role;

drop policy if exists "Super admins read transactions" on public.transactions;
create policy "Super admins read transactions"
  on public.transactions for select
  to authenticated
  using ((select public.is_super_admin()));

drop policy if exists "Super admins insert transactions" on public.transactions;
create policy "Super admins insert transactions"
  on public.transactions for insert
  to authenticated
  with check ((select public.is_super_admin()));

-- 6. Real-time publication
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'transactions'
  ) then
    alter publication supabase_realtime add table public.transactions;
  end if;
end $$;

-- 7. Per-Organization Executive Summary View (security_invoker respects RLS)
create or replace view public.v_org_ledger_summary
with (security_invoker = true) as
with cust_agg as (
  select org_code, count(*) as customer_count
  from public.customers
  group by org_code
),
txn_agg as (
  select
    org_code,
    count(*) as transaction_count,
    coalesce(round(sum(amount) filter (where status = 'Completed' and amount > 0), 2), 0.00) as completed_revenue,
    coalesce(round(sum(abs(amount)) filter (where status = 'Completed' and amount < 0), 2), 0.00) as completed_refunds_outflows,
    coalesce(round(sum(amount) filter (where status = 'Completed'), 2), 0.00) as net_running_total,
    coalesce(round(sum(amount) filter (where status = 'Pending'), 2), 0.00) as pending_total,
    coalesce(round(sum(amount) filter (where status = 'Disputed'), 2), 0.00) as disputed_total,
    count(*) filter (where status = 'Failed') as failed_count
  from public.transactions
  group by org_code
)
select
  o.org_code,
  o.name as organization_name,
  o.slug,
  coalesce(c.customer_count, 0) as customer_count,
  coalesce(t.transaction_count, 0) as transaction_count,
  coalesce(t.completed_revenue, 0.00) as completed_revenue,
  coalesce(t.completed_refunds_outflows, 0.00) as completed_refunds_outflows,
  coalesce(t.net_running_total, 0.00) as net_running_total,
  coalesce(t.pending_total, 0.00) as pending_total,
  coalesce(t.disputed_total, 0.00) as disputed_total,
  coalesce(t.failed_count, 0) as failed_count
from public.organizations o
left join cust_agg c on c.org_code = o.org_code
left join txn_agg t on t.org_code = o.org_code
order by o.org_code;

grant select on public.v_org_ledger_summary to authenticated;
