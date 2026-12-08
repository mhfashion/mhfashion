-- MH Fashion — Migration 0015: Universal Product Configuration Engine
-- Run this in the Supabase SQL Editor after 0014_product_design_svg.sql.
--
-- One configuration engine for every product type. Nothing here is specific to a T-shirt, a phone
-- cover or a cup: a product type declares which capabilities it supports, an attribute library is
-- shared by all products, and a compatibility matrix decides which values may follow which. Variants,
-- prices and stock are rows, so adding an attribute, an option, a product type or a capability never
-- adds a column and never needs a frontend release.
--
-- 0012 already owns the pricing half (attributes, attribute_values, product_attributes,
-- product_variants, variant_options, variant_prices, availability, price_history, set_variant_price,
-- sellable_variants, product_variant_prices). This migration extends those tables in place and adds
-- the missing modules; it never renames or drops an existing column, so the current admin screens and
-- storefront keep working while the engine is switched on.

-- ============================================================
-- ============================================================
-- 0. Prerequisites
-- ============================================================
-- This file must run on a database where 0012 may never have been applied. Every object it needs is
-- created here with `if not exists`, so the engine can be installed in one pass and a database that
-- already has them is left untouched.
create extension if not exists pgcrypto;

-- `is_super_admin()` comes from 0007; create it only when that migration is missing, so an existing
-- definition is never replaced.
do $$
begin
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'is_super_admin'
  ) then
    create table if not exists public.user_roles (
      user_id uuid primary key references auth.users (id) on delete cascade,
      username text not null unique,
      role text not null default 'admin',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    execute $fn$
      create or replace function public.is_super_admin()
      returns boolean
      language sql
      stable
      security definer
      set search_path = public
      as $body$
        select exists (
          select 1 from public.user_roles
          where user_id = (select auth.uid())
            and role in ('super_admin', 'admin')
        );
      $body$;
    $fn$;
  end if;
end $$;

-- The 0012 base tables. `create table if not exists` leaves an existing table (and its data) alone.
create table if not exists public.attributes (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  sort_order integer not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.product_attributes (
  product_id uuid not null references public.products (id) on delete cascade,
  attribute_id uuid not null references public.attributes (id) on delete cascade,
  sort_order integer not null default 0,
  primary key (product_id, attribute_id)
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  signature text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, signature)
);

create table if not exists public.variant_options (
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  attribute_id uuid not null references public.attributes (id) on delete cascade,
  value text not null,
  primary key (variant_id, attribute_id)
);

create table if not exists public.variant_prices (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  price_ks integer check (price_ks > 0),
  price_usd numeric(10, 2) check (price_usd > 0),
  availability text not null default 'Available'
    check (availability in ('Available', 'Out of Stock', 'Temporarily Unavailable', 'Disabled')),
  stock_quantity integer,
  low_stock_threshold integer,
  restock_quantity integer,
  stock_tracking boolean not null default false,
  sku text,
  note text,
  disable_reason text,
  version integer not null default 1,
  updated_by text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.product_availability (
  product_id uuid primary key references public.products (id) on delete cascade,
  availability text not null default 'Available'
    check (availability in ('Available', 'Out of Stock', 'Temporarily Unavailable', 'Disabled')),
  updated_at timestamptz not null default now()
);

create table if not exists public.option_availability (
  product_id uuid not null references public.products (id) on delete cascade,
  attribute_id uuid not null references public.attributes (id) on delete cascade,
  value text not null,
  availability text not null default 'Available'
    check (availability in ('Available', 'Out of Stock', 'Temporarily Unavailable', 'Disabled')),
  primary key (product_id, attribute_id, value)
);

create table if not exists public.price_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  signature text not null,
  old_price_ks integer,
  new_price_ks integer check (new_price_ks > 0),
  old_price_usd numeric(10, 2),
  new_price_usd numeric(10, 2),
  old_availability text,
  new_availability text,
  note text,
  changed_by text not null,
  changed_at timestamptz not null default now()
);

create index if not exists price_history_product_idx on public.price_history (product_id, changed_at desc);
create index if not exists variant_options_value_idx on public.variant_options (attribute_id, value);
create index if not exists product_variants_product_idx on public.product_variants (product_id);

-- The price write, the sellable view and the storefront read, exactly as 0012 defines them.
create or replace function public.set_variant_price(
  p_variant_id uuid,
  p_price_ks integer,
  p_price_usd numeric,
  p_availability text,
  p_expected_version integer,
  p_actor text
) returns public.variant_prices
language plpgsql
security definer
set search_path = public
as $$
declare
  current_price public.variant_prices;
  variant public.product_variants;
  next_price public.variant_prices;
begin
  if p_price_ks is null and p_price_usd is null then
    raise exception 'a variant needs at least one price';
  end if;
  if p_price_ks is not null and p_price_ks <= 0 then
    raise exception 'MMK price must be more than zero';
  end if;
  if p_price_usd is not null and p_price_usd <= 0 then
    raise exception 'USD price must be more than zero';
  end if;
  if p_availability is not null
     and p_availability not in ('Available', 'Out of Stock', 'Temporarily Unavailable', 'Disabled') then
    raise exception 'unknown availability %', p_availability;
  end if;

  select * into current_price from public.variant_prices where variant_id = p_variant_id for update;
  if not found then
    raise exception 'variant % has no price row', p_variant_id;
  end if;
  if current_price.version <> p_expected_version then
    raise exception 'version conflict on variant %', p_variant_id using errcode = '40001';
  end if;

  select * into variant from public.product_variants where id = p_variant_id;

  update public.variant_prices
     set price_ks = coalesce(p_price_ks, price_ks),
         price_usd = coalesce(p_price_usd, price_usd),
         availability = coalesce(p_availability, availability),
         version = version + 1,
         updated_by = p_actor,
         updated_at = now()
   where variant_id = p_variant_id
   returning * into next_price;

  insert into public.price_history (
    product_id, variant_id, signature, old_price_ks, new_price_ks,
    old_price_usd, new_price_usd, old_availability, new_availability, changed_by
  ) values (
    variant.product_id, p_variant_id, variant.signature, current_price.price_ks, next_price.price_ks,
    current_price.price_usd, next_price.price_usd, current_price.availability, next_price.availability, p_actor
  );

  return next_price;
end;
$$;

alter table public.attributes enable row level security;
alter table public.product_attributes enable row level security;
alter table public.product_variants enable row level security;
alter table public.variant_options enable row level security;
alter table public.variant_prices enable row level security;
alter table public.price_history enable row level security;

drop policy if exists "variant prices are public" on public.variant_prices;
drop policy if exists "product variants are public" on public.product_variants;
drop policy if exists "variant options are public" on public.variant_options;
drop policy if exists "attributes are public" on public.attributes;
drop policy if exists "attribute values are public" on public.attribute_values;
drop policy if exists "product attributes are public" on public.product_attributes;
drop policy if exists "price history is admin only" on public.price_history;

create policy "variant prices are public" on public.variant_prices for select using (true);
create policy "product variants are public" on public.product_variants for select using (true);
create policy "variant options are public" on public.variant_options for select using (true);
create policy "attributes are public" on public.attributes for select using (true);
create policy "attribute values are public" on public.attribute_values for select using (true);
create policy "product attributes are public" on public.product_attributes for select using (true);
create policy "price history is admin only" on public.price_history for select using (public.is_super_admin());

create or replace view public.sellable_variants as
select
  v.id as variant_id,
  v.product_id,
  v.signature,
  p.price_ks,
  p.price_usd
from public.product_variants v
join public.variant_prices p on p.variant_id = v.id
join public.product_availability pa on pa.product_id = v.product_id
where v.enabled
  and p.price_ks is not null
  and p.price_usd is not null
  and p.availability = 'Available'
  and pa.availability = 'Available'
  and not exists (
    select 1
    from public.variant_options o
    join public.option_availability oa
      on oa.product_id = v.product_id
     and oa.attribute_id = o.attribute_id
     and oa.value = o.value
    where o.variant_id = v.id
      and oa.availability <> 'Available'
  );

create or replace function public.product_variant_prices(p_product_id uuid)
returns table (signature text, options jsonb, price_ks integer, price_usd numeric, availability text)
language sql
stable
security definer
set search_path = public
as $$
  select
    v.signature,
    coalesce(jsonb_object_agg(a.key, o.value) filter (where a.key is not null), '{}'::jsonb) as options,
    p.price_ks,
    p.price_usd,
    p.availability
  from public.product_variants v
  join public.variant_prices p on p.variant_id = v.id
  left join public.variant_options o on o.variant_id = v.id
  left join public.attributes a on a.id = o.attribute_id
  where v.product_id = p_product_id
    and v.enabled
  group by v.id, v.signature, p.price_ks, p.price_usd, p.availability
  order by v.signature;
$$;

grant execute on function public.product_variant_prices(uuid) to anon, authenticated;
grant execute on function public.set_variant_price(uuid, integer, numeric, text, integer, text) to authenticated;

-- `attribute_values` predates this file (0001 owns the legacy shape). Create the canonical table only
-- when nothing exists, so a fresh database can install the engine without running 0001 first.
create table if not exists public.attribute_values (
  id uuid primary key default gen_random_uuid(),
  attribute_id uuid references public.attributes (id) on delete cascade,
  value text not null,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 1. Product types and their capability profiles
-- ============================================================
create table if not exists public.product_types (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  image_url text,
  display_order integer not null default 0,
  active boolean not null default true,
  archived_at timestamptz,
  capabilities jsonb not null default '{}'::jsonb,
  editor_profile jsonb,
  layout jsonb,
  pricing_mode text not null default 'fixed' check (pricing_mode in ('fixed', 'rule')),
  inventory_policy jsonb not null default '{"track": false, "allow_backorder": false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products
  add column if not exists product_type_id uuid references public.product_types (id) on delete set null,
  add column if not exists sku text,
  add column if not exists description text,
  add column if not exists images jsonb not null default '[]'::jsonb,
  add column if not exists display_order integer not null default 0,
  add column if not exists status text not null default 'draft'
    check (status in ('draft', 'active', 'inactive', 'archived')),
  add column if not exists publication_status text not null default 'draft'
    check (publication_status in ('draft', 'published', 'unpublished')),
  add column if not exists published_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists config_version integer not null default 1;

create index if not exists products_type_idx on public.products (product_type_id);
create index if not exists products_publication_idx on public.products (publication_status, status);

-- ============================================================
-- 2. Attribute library: one row per attribute, one row per value
-- ============================================================
alter table public.attributes
  add column if not exists description text,
  add column if not exists input_type text not null default 'dropdown',
  add column if not exists display_type text not null default 'pill',
  add column if not exists required boolean not null default true,
  add column if not exists multi_select boolean not null default false,
  add column if not exists default_value text,
  add column if not exists validation jsonb not null default '{}'::jsonb,
  add column if not exists customer_visible boolean not null default true,
  add column if not exists admin_only boolean not null default false,
  add column if not exists archived_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

-- 0001 created `attribute_values` with `attribute_type_id`, so 0012's `create table if not exists` was a
-- no-op and the table never received `attribute_id`. Add it here, before anything below references it;
-- 0016 backfills it from the legacy `attribute_type_id` column.
alter table public.attribute_values
  add column if not exists attribute_id uuid references public.attributes (id) on delete cascade;

create index if not exists attribute_values_attribute_id_idx on public.attribute_values (attribute_id);

-- 0012's definition of this table never ran (0001 owns it), so `sort_order` and `enabled` are missing
-- on a live database too. Every column the functions below read is added here.
alter table public.attribute_values
  add column if not exists sort_order integer not null default 0,
  add column if not exists enabled boolean not null default true,
  add column if not exists code text,
  add column if not exists image_url text,
  add column if not exists hex text,
  add column if not exists availability text not null default 'Available'
    check (availability in ('Available', 'Out of Stock', 'Temporarily Unavailable', 'Disabled')),
  add column if not exists archived_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists attribute_values_attribute_idx on public.attribute_values (attribute_id, sort_order);

alter table public.product_attributes
  add column if not exists mode text not null default 'required'
    check (mode in ('required', 'optional', 'hidden')),
  add column if not exists default_value text,
  add column if not exists display_style text,
  add column if not exists validation jsonb not null default '{}'::jsonb,
  add column if not exists customer_visible boolean not null default true;

-- ============================================================
-- 3. Compatibility engine
-- ============================================================
create table if not exists public.attribute_compatibility_rules (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products (id) on delete cascade,
  parent_attribute_id uuid not null references public.attributes (id) on delete cascade,
  child_attribute_id uuid not null references public.attributes (id) on delete cascade,
  logic text not null default 'and' check (logic in ('and', 'or')),
  mode text not null default 'restrict' check (mode in ('restrict', 'require', 'hide')),
  enabled boolean not null default true,
  priority integer not null default 0,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_attribute_id <> child_attribute_id)
);

create table if not exists public.attribute_compatibility_values (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references public.attribute_compatibility_rules (id) on delete cascade,
  side text not null check (side in ('parent', 'child')),
  value text not null,
  allowed boolean not null default true,
  unique (rule_id, side, value)
);

create index if not exists compatibility_rules_product_idx
  on public.attribute_compatibility_rules (product_id, parent_attribute_id, child_attribute_id);

-- ============================================================
-- 4. Variant lifecycle, pricing rules and inventory movements
-- ============================================================
alter table public.product_variants
  add column if not exists sku text,
  add column if not exists image_url text,
  add column if not exists weight_grams integer,
  add column if not exists barcode text,
  add column if not exists status text not null default 'active'
    check (status in ('active', 'inactive', 'out_of_stock', 'archived')),
  add column if not exists archived_at timestamptz;

create unique index if not exists product_variants_sku_key on public.product_variants (sku) where sku is not null;

create table if not exists public.product_pricing (
  product_id uuid primary key references public.products (id) on delete cascade,
  mode text not null default 'fixed' check (mode in ('fixed', 'rule')),
  base_price_ks integer check (base_price_ks is null or base_price_ks >= 0),
  base_price_usd numeric(10, 2) check (base_price_usd is null or base_price_usd >= 0),
  rounding text not null default 'none' check (rounding in ('none', 'nearest_100', 'nearest_500', 'nearest_1000', 'ceil_100')),
  exchange_rate numeric(12, 4),
  convert_currency boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.product_price_rules (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  attribute_id uuid not null references public.attributes (id) on delete cascade,
  value text not null,
  surcharge_ks integer not null default 0,
  surcharge_usd numeric(10, 2) not null default 0,
  enabled boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  unique (product_id, attribute_id, value)
);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  delta integer not null,
  quantity_after integer,
  reason text not null check (reason in ('restock', 'sale', 'return', 'adjustment', 'cancellation', 'correction')),
  note text,
  actor text not null,
  created_at timestamptz not null default now()
);

create index if not exists inventory_movements_variant_idx
  on public.inventory_movements (variant_id, created_at desc);

-- ============================================================
-- 5. Custom fields (metadata-driven, never a new column per field)
-- ============================================================
create table if not exists public.product_custom_fields (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  label text not null,
  product_type_id uuid references public.product_types (id) on delete cascade,
  product_id uuid references public.products (id) on delete cascade,
  field_type text not null default 'text'
    check (field_type in ('text', 'long_text', 'number', 'decimal', 'boolean', 'date', 'dropdown', 'multi_select', 'image', 'file', 'url', 'json')),
  required boolean not null default false,
  options jsonb not null default '[]'::jsonb,
  validation jsonb not null default '{}'::jsonb,
  default_value jsonb,
  display_order integer not null default 0,
  customer_visible boolean not null default false,
  admin_only boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (code, product_type_id, product_id)
);

create table if not exists public.product_custom_field_values (
  field_id uuid not null references public.product_custom_fields (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  value jsonb,
  updated_at timestamptz not null default now(),
  primary key (field_id, product_id)
);

-- ============================================================
-- 6. Integration registry and configuration versioning
-- ============================================================
create table if not exists public.product_integrations (
  id uuid primary key default gen_random_uuid(),
  product_type_id uuid not null references public.product_types (id) on delete cascade,
  target text not null,
  enabled boolean not null default true,
  status text not null default 'ready' check (status in ('ready', 'warning', 'missing', 'unsupported', 'error')),
  capabilities jsonb not null default '{}'::jsonb,
  mapping jsonb not null default '{}'::jsonb,
  config_version integer not null default 1,
  last_error text,
  updated_at timestamptz not null default now(),
  unique (product_type_id, target)
);

create table if not exists public.product_configuration_versions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  version integer not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'superseded')),
  snapshot jsonb not null,
  notes text,
  created_by text not null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (product_id, version)
);

create table if not exists public.product_configuration_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  entity text not null,
  entity_id uuid,
  action text not null,
  summary text,
  before jsonb,
  after jsonb,
  actor text not null,
  created_at timestamptz not null default now()
);

create index if not exists product_configuration_history_product_idx
  on public.product_configuration_history (product_id, created_at desc);

-- ============================================================
-- 7. Engine functions
-- ============================================================
-- The canonical variant fingerprint. The app builds the same string, so a combination generated on
-- screen and one generated here always collapse to one row.
create or replace function public.variant_signature(p_options jsonb)
returns text
language sql
immutable
as $$
  select coalesce(string_agg(key || '=' || value, '|' order by key), '')
  from jsonb_each_text(coalesce(p_options, '{}'::jsonb));
$$;

-- Which child values are still offered for the current parent selection. One row per value, so the
-- caller never re-implements AND/OR handling.
create or replace function public.compatible_values(
  p_product_id uuid,
  p_child_attribute_id uuid,
  p_selection jsonb
)
returns setof text
language sql
stable
as $$
  with candidates as (
    select av.value
    from public.attribute_values av
    where av.attribute_id = p_child_attribute_id
      and av.enabled
      and av.archived_at is null
      and av.availability = 'Available'
  ),
  applicable as (
    select r.id, r.logic, r.mode, r.parent_attribute_id
    from public.attribute_compatibility_rules r
    where r.child_attribute_id = p_child_attribute_id
      and r.enabled
      and (r.product_id is null or r.product_id = p_product_id)
      and exists (
        select 1
        from public.attributes a
        join jsonb_object_keys(coalesce(p_selection, '{}'::jsonb)) as k(key) on k.key = a.key
        where a.id = r.parent_attribute_id
      )
  ),
  matched as (
    select a.id, a.logic, a.mode
    from applicable a
    where (
      a.logic = 'and' and not exists (
        select 1
        from public.attributes pa
        join public.attribute_compatibility_values cv
          on cv.rule_id = a.id and cv.side = 'parent' and cv.allowed
        where pa.id = a.parent_attribute_id
          and not exists (
            select 1 from jsonb_each_text(p_selection) s
            where s.key = pa.key and s.value = cv.value
          )
      )
    ) or (
      a.logic = 'or' and exists (
        select 1
        from public.attributes pa
        join public.attribute_compatibility_values cv
          on cv.rule_id = a.id and cv.side = 'parent' and cv.allowed
        join jsonb_each_text(p_selection) s on s.key = pa.key and s.value = cv.value
        where pa.id = a.parent_attribute_id
      )
    )
  )
  select c.value
  from candidates c
  where not exists (
    select 1
    from matched m
    where m.mode = 'restrict'
      and not exists (
        select 1 from public.attribute_compatibility_values ok
        where ok.rule_id = m.id and ok.side = 'child' and ok.value = c.value and ok.allowed
      )
  )
  and not exists (
    select 1
    from matched m
    join public.attribute_compatibility_values cv
      on cv.rule_id = m.id and cv.side = 'child' and cv.allowed and cv.value = c.value
    where m.mode = 'hide'
  );
$$;

-- Generate (or refresh) every valid variant of a product. Only combinations the compatibility matrix
-- allows are created, an existing signature is left alone, and the whole pass is one transaction.
create or replace function public.generate_product_variants(p_product_id uuid, p_actor text default 'system')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  attribute record;
  combinations jsonb := '[{}]'::jsonb;
  next_combinations jsonb;
  combo jsonb;
  value text;
  created integer := 0;
  sig text;
begin
  for attribute in
    select a.id, a.key, (pa.mode = 'required') as required
    from public.product_attributes pa
    join public.attributes a on a.id = pa.attribute_id
    where pa.product_id = p_product_id
      and pa.mode <> 'hidden'
      and a.enabled
      and a.archived_at is null
    order by pa.sort_order, a.sort_order
  loop
    next_combinations := '[]'::jsonb;
    for combo in select * from jsonb_array_elements(combinations) loop
      for value in
        select v.value
        from public.attribute_values v
        where v.attribute_id = attribute.id
          and v.enabled
          and v.archived_at is null
          and v.availability = 'Available'
          and v.value in (select * from public.compatible_values(p_product_id, attribute.id, combo))
      loop
        next_combinations := next_combinations || jsonb_build_array(combo || jsonb_build_object(attribute.key, value));
      end loop;
    end loop;
    -- An optional attribute may be left out, so the combinations that stop at the previous level stay.
    if not attribute.required then
      next_combinations := next_combinations || combinations;
    end if;
    combinations := next_combinations;
  end loop;

  for combo in select * from jsonb_array_elements(combinations) loop
    sig := public.variant_signature(combo);
    insert into public.product_variants (product_id, signature)
    values (p_product_id, sig)
    on conflict (product_id, signature) do nothing;
    if found then
      created := created + 1;
    end if;
    insert into public.variant_options (variant_id, attribute_id, value)
    select v.id, a.id, s.value
    from public.product_variants v
    join jsonb_each_text(combo) s on true
    join public.attributes a on a.key = s.key
    where v.product_id = p_product_id and v.signature = sig
    on conflict (variant_id, attribute_id) do update set value = excluded.value;
    insert into public.variant_prices (variant_id, updated_by)
    select v.id, p_actor
    from public.product_variants v
    where v.product_id = p_product_id and v.signature = sig
    on conflict (variant_id) do nothing;
  end loop;

  insert into public.product_configuration_history (product_id, entity, action, summary, actor)
  values (p_product_id, 'variant', 'create', format('%s new variants', created), p_actor);

  return created;
end;
$$;

-- What a variant costs: a fixed price row wins; otherwise Base + surcharges, rounded by the product's
-- own rule. Both currencies are computed independently and never converted unless the product
-- explicitly enabled the exchange-rate policy.
create or replace function public.resolve_variant_price(p_variant_id uuid)
returns table (price_ks integer, price_usd numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  product_id uuid;
  fixed_ks integer;
  fixed_usd numeric;
  pricing_mode text;
  base_ks integer;
  base_usd numeric;
  rounding text;
  exchange_rate numeric;
  convert_currency boolean;
  ks numeric;
  usd numeric;
begin
  select v.product_id into product_id from public.product_variants v where v.id = p_variant_id;
  if product_id is null then
    return;
  end if;

  -- Scalar selects: a missing row leaves the variable NULL instead of leaving a record unassigned.
  select p.price_ks, p.price_usd
    into fixed_ks, fixed_usd
    from public.variant_prices p
   where p.variant_id = p_variant_id;

  select pc.mode, pc.base_price_ks, pc.base_price_usd, pc.rounding, pc.exchange_rate, pc.convert_currency
    into pricing_mode, base_ks, base_usd, rounding, exchange_rate, convert_currency
    from public.product_pricing pc
   where pc.product_id = product_id;

  if fixed_ks is not null or fixed_usd is not null or coalesce(pricing_mode, 'fixed') <> 'rule' then
    price_ks := fixed_ks;
    price_usd := fixed_usd;
    return next;
    return;
  end if;

  select coalesce(base_ks, 0) + coalesce(sum(r.surcharge_ks), 0)
    into ks
    from public.variant_options o
    left join public.product_price_rules r
      on r.product_id = product_id
     and r.attribute_id = o.attribute_id
     and r.value = o.value
     and r.enabled
    where o.variant_id = p_variant_id;

  select coalesce(base_usd, 0) + coalesce(sum(r.surcharge_usd), 0)
    into usd
    from public.variant_options o
    left join public.product_price_rules r
      on r.product_id = product_id
     and r.attribute_id = o.attribute_id
     and r.value = o.value
     and r.enabled
    where o.variant_id = p_variant_id;

  price_ks := case coalesce(rounding, 'none')
    when 'nearest_100' then (round(ks / 100.0) * 100)::integer
    when 'nearest_500' then (round(ks / 500.0) * 500)::integer
    when 'nearest_1000' then (round(ks / 1000.0) * 1000)::integer
    when 'ceil_100' then (ceil(ks / 100.0) * 100)::integer
    else ks::integer
  end;
  price_usd := round(usd, 2);

  if coalesce(convert_currency, false) and exchange_rate is not null and exchange_rate > 0 then
    if price_ks is not null then
      price_usd := round(price_ks / exchange_rate, 2);
    elsif price_usd is not null then
      price_ks := (price_usd * exchange_rate)::integer;
    end if;
  end if;
  return next;
end;
$$;

-- Publish: refuse an incomplete configuration, snapshot it, mark it live. Historical order items keep
-- their own snapshot, so publishing never rewrites what a customer already bought.
create or replace function public.publish_product_configuration(p_product_id uuid, p_actor text)
returns public.product_configuration_versions
language plpgsql
security definer
set search_path = public
as $$
declare
  product public.products;
  next_version integer;
  snapshot jsonb;
  version_row public.product_configuration_versions;
begin
  select * into product from public.products where id = p_product_id for update;
  if not found then raise exception 'product % does not exist', p_product_id; end if;
  if product.archived_at is not null then raise exception 'an archived product cannot be published'; end if;

  if exists (
    select 1
    from public.product_variants v
    join public.variant_prices p on p.variant_id = v.id
    where v.product_id = p_product_id
      and v.status = 'active'
      and (p.price_ks is null or p.price_usd is null)
  ) then
    raise exception 'every active variant needs both an MMK and a USD price';
  end if;

  select coalesce(max(version), 0) + 1 into next_version
  from public.product_configuration_versions where product_id = p_product_id;

  snapshot := jsonb_build_object(
    'product', to_jsonb(product),
    'attributes', coalesce((select jsonb_agg(to_jsonb(pa)) from public.product_attributes pa where pa.product_id = p_product_id), '[]'::jsonb),
    'variants', coalesce((select jsonb_agg(to_jsonb(v)) from public.product_variants v where v.product_id = p_product_id), '[]'::jsonb),
    'prices', coalesce((select jsonb_agg(to_jsonb(vp)) from public.variant_prices vp join public.product_variants v on v.id = vp.variant_id where v.product_id = p_product_id), '[]'::jsonb),
    'rules', coalesce((select jsonb_agg(to_jsonb(r)) from public.attribute_compatibility_rules r where r.product_id = p_product_id), '[]'::jsonb),
    'pricing', (select to_jsonb(pc) from public.product_pricing pc where pc.product_id = p_product_id)
  );

  update public.product_configuration_versions
     set status = 'superseded'
   where product_id = p_product_id and status = 'published';

  insert into public.product_configuration_versions (product_id, version, status, snapshot, created_by, published_at)
  values (p_product_id, next_version, 'published', snapshot, p_actor, now())
  returning * into version_row;

  update public.products
     set publication_status = 'published',
         status = case when status = 'draft' then 'active' else status end,
         published_at = now(),
         config_version = next_version
   where id = p_product_id;

  insert into public.product_configuration_history (product_id, entity, action, summary, actor)
  values (p_product_id, 'product', 'publish', format('published version %s', next_version), p_actor);

  return version_row;
end;
$$;

-- Archive instead of delete: the row stays readable for orders, designs and history.
create or replace function public.archive_product(p_product_id uuid, p_actor text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.products
     set status = 'archived', publication_status = 'unpublished', archived_at = now()
   where id = p_product_id;
  update public.product_variants
     set status = 'archived', archived_at = now(), enabled = false
   where product_id = p_product_id;
  insert into public.product_configuration_history (product_id, entity, action, summary, actor)
  values (p_product_id, 'product', 'archive', 'product archived; historical orders untouched', p_actor);
end;
$$;

-- One read for the storefront: the published configuration of a product, so the page renders from the
-- engine instead of a hardcoded option list.
create or replace function public.product_configuration(p_product_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'product', (select to_jsonb(p) from public.products p where p.id = p_product_id),
    'type', (
      select to_jsonb(t)
      from public.product_types t
      join public.products p on p.product_type_id = t.id
      where p.id = p_product_id
    ),
    'attributes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'key', a.key, 'label', a.label, 'input_type', a.input_type,
        'display_type', a.display_type, 'mode', pa.mode, 'required', pa.mode = 'required',
        'multi_select', a.multi_select,
        'default_value', coalesce(pa.default_value, a.default_value),
        'sort_order', pa.sort_order,
        'values', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', v.id, 'value', v.value, 'code', v.code, 'hex', v.hex,
            'image_url', v.image_url, 'availability', v.availability, 'sort_order', v.sort_order
          ) order by v.sort_order, v.value)
          from public.attribute_values v
          where v.attribute_id = a.id and v.enabled and v.archived_at is null
        ), '[]'::jsonb)
      ) order by pa.sort_order, a.sort_order)
      from public.product_attributes pa
      join public.attributes a on a.id = pa.attribute_id
      where pa.product_id = p_product_id
        and pa.customer_visible
        and pa.mode <> 'hidden'
        and a.enabled
        and a.archived_at is null
    ), '[]'::jsonb),
    'rules', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'parent', pa.key, 'child', ca.key, 'logic', r.logic, 'mode', r.mode,
        'values', coalesce((
          select jsonb_agg(jsonb_build_object('side', cv.side, 'value', cv.value, 'allowed', cv.allowed))
          from public.attribute_compatibility_values cv where cv.rule_id = r.id
        ), '[]'::jsonb)
      ))
      from public.attribute_compatibility_rules r
      join public.attributes pa on pa.id = r.parent_attribute_id
      join public.attributes ca on ca.id = r.child_attribute_id
      where r.enabled and (r.product_id is null or r.product_id = p_product_id)
    ), '[]'::jsonb),
    'variants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'signature', v.signature, 'sku', v.sku, 'status', v.status,
        'options', coalesce((
          select jsonb_object_agg(a.key, o.value)
          from public.variant_options o
          join public.attributes a on a.id = o.attribute_id
          where o.variant_id = v.id
        ), '{}'::jsonb),
        'price_ks', p.price_ks, 'price_usd', p.price_usd,
        'availability', p.availability, 'stock_quantity', p.stock_quantity,
        'stock_tracking', p.stock_tracking
      ))
      from public.product_variants v
      join public.variant_prices p on p.variant_id = v.id
      where v.product_id = p_product_id and v.status <> 'archived'
    ), '[]'::jsonb)
  );
$$;

grant execute on function public.variant_signature(jsonb) to anon, authenticated;
grant execute on function public.compatible_values(uuid, uuid, jsonb) to anon, authenticated;
grant execute on function public.product_configuration(uuid) to anon, authenticated;

-- ============================================================
-- 8. Row level security: the shop reads published configuration, only an admin writes
-- ============================================================
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'product_types', 'attribute_compatibility_rules', 'attribute_compatibility_values',
    'product_pricing', 'product_price_rules', 'inventory_movements',
    'product_custom_fields', 'product_custom_field_values', 'product_integrations',
    'product_configuration_versions', 'product_configuration_history'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
end $$;

-- Policies are recreated so the file can be run twice while the engine is being rolled out.
drop policy if exists "product types are public" on public.product_types;
drop policy if exists "product types are admin writable" on public.product_types;
drop policy if exists "compatibility rules are public" on public.attribute_compatibility_rules;
drop policy if exists "compatibility rules are admin writable" on public.attribute_compatibility_rules;
drop policy if exists "compatibility values are public" on public.attribute_compatibility_values;
drop policy if exists "compatibility values are admin writable" on public.attribute_compatibility_values;
drop policy if exists "pricing settings are public" on public.product_pricing;
drop policy if exists "pricing settings are admin writable" on public.product_pricing;
drop policy if exists "price rules are public" on public.product_price_rules;
drop policy if exists "price rules are admin writable" on public.product_price_rules;
drop policy if exists "integrations are public" on public.product_integrations;
drop policy if exists "integrations are admin writable" on public.product_integrations;
drop policy if exists "published versions are public" on public.product_configuration_versions;
drop policy if exists "configuration versions are admin writable" on public.product_configuration_versions;
drop policy if exists "configuration history is admin readable" on public.product_configuration_history;
drop policy if exists "inventory movements are admin only" on public.inventory_movements;
drop policy if exists "custom fields are public" on public.product_custom_fields;
drop policy if exists "custom fields are admin writable" on public.product_custom_fields;
drop policy if exists "custom field values are public" on public.product_custom_field_values;
drop policy if exists "custom field values are admin writable" on public.product_custom_field_values;

create policy "product types are public" on public.product_types for select using (true);
create policy "product types are admin writable" on public.product_types for all
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "compatibility rules are public" on public.attribute_compatibility_rules for select using (true);
create policy "compatibility rules are admin writable" on public.attribute_compatibility_rules for all
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "compatibility values are public" on public.attribute_compatibility_values for select using (true);
create policy "compatibility values are admin writable" on public.attribute_compatibility_values for all
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "pricing settings are public" on public.product_pricing for select using (true);
create policy "pricing settings are admin writable" on public.product_pricing for all
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "price rules are public" on public.product_price_rules for select using (true);
create policy "price rules are admin writable" on public.product_price_rules for all
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "integrations are public" on public.product_integrations for select using (true);
create policy "integrations are admin writable" on public.product_integrations for all
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "published versions are public" on public.product_configuration_versions
  for select using (status = 'published');
create policy "configuration versions are admin writable" on public.product_configuration_versions for all
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "configuration history is admin readable" on public.product_configuration_history
  for select using (public.is_super_admin());
create policy "inventory movements are admin only" on public.inventory_movements
  for select using (public.is_super_admin());
create policy "custom fields are public" on public.product_custom_fields
  for select using (customer_visible and not admin_only);
create policy "custom fields are admin writable" on public.product_custom_fields for all
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "custom field values are public" on public.product_custom_field_values for select using (true);
create policy "custom field values are admin writable" on public.product_custom_field_values for all
  using (public.is_super_admin()) with check (public.is_super_admin());

-- ============================================================
-- 9. Seed the product types the catalogue already sells, then link existing rows
-- ============================================================
-- Capabilities are the only switch the website and the editor read; a type without an editor profile
-- is simply not editable, which is exactly the "purchasable but not customizable" case.
insert into public.product_types (code, name, display_order, capabilities, pricing_mode, inventory_policy)
values
  ('t-shirt', 'T-Shirt', 10,
    '{"supports_customization": true, "supports_editor": true, "supports_mockup": true, "supports_3d_preview": true, "supports_variants": true, "supports_inventory": true, "supports_print_areas": true, "supports_svg": true, "supports_image_upload": true, "supports_multiple_views": true, "supports_custom_dimensions": false}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb),
  ('kids-t-shirt', 'Kids T-Shirt', 20,
    '{"supports_customization": true, "supports_editor": true, "supports_mockup": true, "supports_3d_preview": true, "supports_variants": true, "supports_inventory": true, "supports_print_areas": true, "supports_svg": true, "supports_image_upload": true, "supports_multiple_views": true, "supports_custom_dimensions": false}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb),
  ('hoodie', 'Hoodie', 30,
    '{"supports_customization": true, "supports_editor": false, "supports_mockup": true, "supports_3d_preview": false, "supports_variants": true, "supports_inventory": true, "supports_print_areas": false, "supports_svg": false, "supports_image_upload": false, "supports_multiple_views": false, "supports_custom_dimensions": false}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb),
  ('polo', 'Polo', 40,
    '{"supports_customization": true, "supports_editor": false, "supports_mockup": true, "supports_3d_preview": false, "supports_variants": true, "supports_inventory": true, "supports_print_areas": false, "supports_svg": false, "supports_image_upload": false, "supports_multiple_views": false, "supports_custom_dimensions": false}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb),
  ('jersey', 'Jersey', 50,
    '{"supports_customization": true, "supports_editor": true, "supports_mockup": true, "supports_3d_preview": true, "supports_variants": true, "supports_inventory": true, "supports_print_areas": true, "supports_svg": true, "supports_image_upload": true, "supports_multiple_views": true, "supports_custom_dimensions": false}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb),
  ('cap', 'Cap', 60,
    '{"supports_customization": true, "supports_editor": false, "supports_mockup": true, "supports_3d_preview": false, "supports_variants": true, "supports_inventory": true, "supports_print_areas": false, "supports_svg": false, "supports_image_upload": false, "supports_multiple_views": false, "supports_custom_dimensions": false}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb),
  ('cup', 'Cup', 70,
    '{"supports_customization": true, "supports_editor": false, "supports_mockup": true, "supports_3d_preview": false, "supports_variants": true, "supports_inventory": true, "supports_print_areas": false, "supports_svg": false, "supports_image_upload": false, "supports_multiple_views": false, "supports_custom_dimensions": false}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb),
  ('bag', 'Bag', 80,
    '{"supports_customization": true, "supports_editor": false, "supports_mockup": true, "supports_3d_preview": false, "supports_variants": true, "supports_inventory": true, "supports_print_areas": false, "supports_svg": false, "supports_image_upload": false, "supports_multiple_views": false, "supports_custom_dimensions": false}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb),
  ('phone-cover', 'Phone Cover', 90,
    '{"supports_customization": true, "supports_editor": true, "supports_mockup": true, "supports_3d_preview": true, "supports_variants": true, "supports_inventory": true, "supports_print_areas": true, "supports_svg": true, "supports_image_upload": true, "supports_multiple_views": true, "supports_custom_dimensions": true}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb),
  ('accessory', 'Accessory', 100,
    '{"supports_customization": false, "supports_editor": false, "supports_mockup": false, "supports_3d_preview": false, "supports_variants": true, "supports_inventory": true, "supports_print_areas": false, "supports_svg": false, "supports_image_upload": false, "supports_multiple_views": false, "supports_custom_dimensions": false}'::jsonb,
    'fixed', '{"track": true, "allow_backorder": false}'::jsonb)
on conflict (code) do nothing;

-- `products.product_type` arrives with 0002. Link by it only when it exists, so a catalogue without
-- that column still installs the engine and simply has nothing to link.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = 'product_type'
  ) then
    execute $q$
      update public.products p
         set product_type_id = t.id
        from public.product_types t
       where p.product_type_id is null
         and p.product_type is not null
         and lower(trim(p.product_type)) in (lower(t.name), lower(t.code))
    $q$;
  end if;
end $$;

-- Every existing product keeps selling: a row with no type simply has no engine profile yet.
update public.products
   set publication_status = 'published', status = 'active'
 where publication_status = 'draft' and archived_at is null and product_type_id is not null;
