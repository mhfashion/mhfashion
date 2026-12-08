-- MH Fashion — Migration 0016: reconcile the two attribute schemas and add the admin write paths
-- Run this in the Supabase SQL Editor after 0015_product_configuration_engine.sql.
--
-- 0001 created `attribute_types`, `attribute_values` (with `attribute_type_id`) and
-- `product_attribute_types`; 0012 created `attributes`, `product_attributes`, `product_variants`,
-- `variant_options`, `variant_prices`. Because 0012 used `create table if not exists`, its
-- `attribute_values` definition was skipped on a live database, so that table only ever had the 0001
-- shape while `variant_options` pointed at `attributes`.
--
-- The authoritative model is 0012/0015: `attributes` -> `attribute_values.attribute_id` ->
-- `product_attributes` -> `product_variants` -> `variant_options` -> `variant_prices`. The 0001 tables
-- stay in place (the storefront's option boxes still read them) and are migrated into that model here.
-- Nothing is renamed or dropped, every step is idempotent, and a row that already has a canonical
-- counterpart is not duplicated.

-- 0001's tables hold the legacy rows. On a database where 0001 was never applied they are created empty
-- here, so this file still runs in one pass and simply has nothing to migrate.
create table if not exists public.attribute_types (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.product_attribute_types (
  product_id uuid not null references public.products (id) on delete cascade,
  attribute_type_id uuid not null references public.attribute_types (id) on delete cascade,
  primary key (product_id, attribute_type_id)
);

alter table public.attribute_values
  add column if not exists attribute_type_id uuid references public.attribute_types (id) on delete cascade;

-- ============================================================
-- 1. Legacy attribute types become library attributes
-- ============================================================
-- The key is derived from the name, lower-cased and dashed; a name already used as a key is reused, so
-- running this twice cannot create a second 'fabric-type'.
with prepared as (
  select
    at.id as legacy_id,
    at.name,
    at.display_order,
    coalesce(
      nullif(trim(both '-' from lower(regexp_replace(at.name, '[^a-zA-Z0-9]+', '-', 'g'))), ''),
      'attribute-' || left(at.id::text, 8)
    ) as candidate_key
  from public.attribute_types at
),
keyed as (
  select p.*, row_number() over (partition by p.candidate_key order by p.name) as rank
  from prepared p
)
insert into public.attributes (key, label, sort_order)
select
  case when k.rank = 1 then k.candidate_key else k.candidate_key || '-' || k.rank end,
  k.name,
  coalesce(k.display_order, 0)
from keyed k
where not exists (
  select 1 from public.attributes a where a.label = k.name
)
on conflict (key) do nothing;

-- ============================================================
-- 2. Legacy values get their canonical attribute and are copied across
-- ============================================================
update public.attribute_values av
   set attribute_id = a.id
  from public.attribute_types at
  join public.attributes a on a.label = at.name
 where av.attribute_id is null
   and av.attribute_type_id = at.id;

-- The legacy value row *is* the canonical row once it has its attribute_id, so there is nothing to copy:
-- one table, one row per value.
-- ============================================================
-- 3. Legacy product links become product_attributes rows
-- ============================================================
insert into public.product_attributes (product_id, attribute_id, sort_order, mode)
select pat.product_id, a.id, coalesce(at.display_order, 0), 'required'
from public.product_attribute_types pat
join public.attribute_types at on at.id = pat.attribute_type_id
join public.attributes a on a.label = at.name
on conflict (product_id, attribute_id) do nothing;

-- ============================================================
-- 4. The storefront's option boxes read the canonical model, with a legacy fallback
-- ============================================================
-- One call per product: the attributes it sells, their offered values and whether a value generates a
-- variant. When the product has no canonical rows yet (an un-migrated catalogue) it answers from the
-- 0001 tables, so switching the storefront over cannot blank a page.
create or replace function public.product_option_groups(p_product_id uuid)
returns table (
  attribute_id uuid,
  attribute_key text,
  label text,
  mode text,
  input_type text,
  multi_select boolean,
  sort_order integer,
  option_values jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  with canonical as (
    select pa.attribute_id, pa.sort_order, pa.mode, a.key, a.label, a.input_type, a.multi_select
    from public.product_attributes pa
    join public.attributes a on a.id = pa.attribute_id
    where pa.product_id = p_product_id
      and pa.customer_visible
      and pa.mode <> 'hidden'
      and a.enabled
      and a.archived_at is null
  ),
  legacy as (
    select null::uuid as attribute_id, at.display_order as sort_order, 'required'::text as mode,
           coalesce(nullif(trim(both '-' from lower(regexp_replace(at.name, '[^a-zA-Z0-9]+', '-', 'g'))), ''), at.name) as key,
           at.name as label, 'dropdown'::text as input_type, false as multi_select, at.id as legacy_id
    from public.product_attribute_types pat
    join public.attribute_types at on at.id = pat.attribute_type_id
    where pat.product_id = p_product_id
  )
  select
    c.attribute_id, c.key, c.label, c.mode, c.input_type, c.multi_select, c.sort_order,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'value', v.value, 'code', v.code, 'hex', v.hex, 'image_url', v.image_url,
        'availability', v.availability, 'sort_order', v.sort_order
      ) order by v.sort_order, v.value)
      from public.attribute_values v
      where v.attribute_id = c.attribute_id
        and v.enabled
        and v.archived_at is null
    ), '[]'::jsonb) as option_values
  from canonical c
  union all
  select
    l.attribute_id, l.key, l.label, l.mode, l.input_type, l.multi_select, l.sort_order,
    coalesce((
      select jsonb_agg(jsonb_build_object('value', v.value) order by v.created_at)
      from public.attribute_values v
      where v.attribute_type_id = l.legacy_id
    ), '[]'::jsonb) as option_values
  from legacy l
  where not exists (select 1 from canonical)
  order by sort_order, label;
$$;

grant execute on function public.product_option_groups(uuid) to anon, authenticated;

-- ============================================================
-- 5. What a change would touch, before the admin confirms it
-- ============================================================
create or replace function public.attribute_usage(p_attribute_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'products', (select count(*) from public.product_attributes where attribute_id = p_attribute_id),
    'values', (select count(*) from public.attribute_values where attribute_id = p_attribute_id and archived_at is null),
    'variants', (
      select count(distinct o.variant_id)
      from public.variant_options o
      where o.attribute_id = p_attribute_id
    ),
    'priced_variants', (
      select count(distinct o.variant_id)
      from public.variant_options o
      join public.variant_prices p on p.variant_id = o.variant_id
      where o.attribute_id = p_attribute_id
        and (p.price_ks is not null or p.price_usd is not null)
    ),
    'priced_rows', (select count(*) from public.product_price_rules where attribute_id = p_attribute_id),
    'history_rows', (
      select count(*) from public.price_history h
      join public.variant_options o on o.variant_id = h.variant_id
      where o.attribute_id = p_attribute_id
    )
  );
$$;

grant execute on function public.attribute_usage(uuid) to authenticated;

-- Archiving is the safe alternative to deleting: the attribute and its values stop being offered, and
-- every reference (orders, prices, history, designs) stays readable. A priced or sold attribute is
-- refused unless the caller passes p_force, so the admin sees what is affected first.
create or replace function public.archive_attribute(p_attribute_id uuid, p_actor text, p_force boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  usage jsonb;
begin
  usage := public.attribute_usage(p_attribute_id);
  if not p_force and (
       (usage->>'priced_variants')::int > 0
    or (usage->>'priced_rows')::int > 0
    or (usage->>'variants')::int > 0
  ) then
    raise exception 'attribute is in use (%), confirm the archive first', usage;
  end if;

  update public.attributes set enabled = false, archived_at = now(), updated_at = now() where id = p_attribute_id;
  update public.attribute_values set enabled = false, archived_at = now(), updated_at = now()
   where attribute_id = p_attribute_id and archived_at is null;

  insert into public.product_configuration_history (product_id, entity, entity_id, action, summary, actor)
  select distinct pa.product_id, 'attribute', p_attribute_id, 'archive', 'attribute archived', p_actor
  from public.product_attributes pa
  where pa.attribute_id = p_attribute_id;

  return usage;
end;
$$;

grant execute on function public.archive_attribute(uuid, text, boolean) to authenticated;

-- ============================================================
-- 6. Saving a compatibility cell / row, safely
-- ============================================================
-- One rule per (product, parent, child). The whole save is one transaction, and a save that would leave a
-- priced variant in an unsellable combination is refused with the count instead of quietly deleting it.
create or replace function public.save_compatibility_rule(
  p_product_id uuid,
  p_parent_key text,
  p_child_key text,
  p_logic text,
  p_mode text,
  p_pairs jsonb,
  p_actor text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  parent_id uuid;
  child_id uuid;
  rule_id uuid;
  orphans integer;
  allowed text[];
begin
  select id into parent_id from public.attributes where key = p_parent_key;
  select id into child_id from public.attributes where key = p_child_key;
  if parent_id is null or child_id is null then
    raise exception 'unknown attribute key (% / %)', p_parent_key, p_child_key;
  end if;
  if parent_id = child_id then
    raise exception 'an attribute cannot depend on itself';
  end if;
  if p_logic not in ('and', 'or') then
    raise exception 'unknown logic %', p_logic;
  end if;
  if p_mode not in ('restrict', 'require', 'hide') then
    raise exception 'unknown mode %', p_mode;
  end if;
  if jsonb_typeof(p_pairs) <> 'array' then
    raise exception 'the pairs must be a JSON array';
  end if;

  select coalesce(array_agg(entry->>'value'), '{}'::text[]) into allowed
  from jsonb_array_elements(p_pairs) entry
  where entry->>'side' = 'child' and coalesce((entry->>'allowed')::boolean, true);

  if p_mode = 'restrict' then
    -- A variant that already carries a price must not become impossible.
    select count(*) into orphans
    from public.product_variants v
    join public.variant_options o on o.variant_id = v.id and o.attribute_id = child_id
    join public.variant_prices pr on pr.variant_id = v.id
    where v.product_id = p_product_id
      and v.status <> 'archived'
      and not (o.value = any (allowed))
      and (pr.price_ks is not null or pr.price_usd is not null);
    if orphans > 0 then
      raise exception '% priced variants would fall outside the new rule; remove their prices or widen the rule first', orphans;
    end if;
  end if;

  delete from public.attribute_compatibility_rules
   where product_id = p_product_id
     and parent_attribute_id = parent_id
     and child_attribute_id = child_id;

  insert into public.attribute_compatibility_rules
    (product_id, parent_attribute_id, child_attribute_id, logic, mode)
  values (p_product_id, parent_id, child_id, p_logic, p_mode)
  returning id into rule_id;

  insert into public.attribute_compatibility_values (rule_id, side, value, allowed)
  select rule_id, entry->>'side', entry->>'value', coalesce((entry->>'allowed')::boolean, true)
  from jsonb_array_elements(p_pairs) entry
  where entry->>'side' in ('parent', 'child')
  on conflict (rule_id, side, value) do update set allowed = excluded.allowed;

  insert into public.product_configuration_history (product_id, entity, entity_id, action, summary, actor)
  values (p_product_id, 'rule', rule_id, 'update',
          format('%s -> %s (%s/%s)', p_parent_key, p_child_key, p_logic, p_mode), p_actor);

  return rule_id;
end;
$$;

grant execute on function public.save_compatibility_rule(uuid, text, text, text, text, jsonb, text) to authenticated;

-- ============================================================
-- 7. Assigning attributes to a product, as one transaction
-- ============================================================
create or replace function public.save_product_attributes(p_product_id uuid, p_rows jsonb, p_actor text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  entry jsonb;
  attribute_id uuid;
  applied integer := 0;
  orphaned integer;
begin
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'the rows must be a JSON array';
  end if;

  -- An attribute that already prices a variant cannot simply be dropped from the product.
  select count(*) into orphaned
  from public.product_attributes pa
  where pa.product_id = p_product_id
    and not exists (
      select 1 from jsonb_array_elements(p_rows) e
      where e->>'key' = (select a.key from public.attributes a where a.id = pa.attribute_id)
    )
    and exists (
      select 1
      from public.variant_options o
      join public.product_variants v on v.id = o.variant_id
      join public.variant_prices pr on pr.variant_id = v.id
      where v.product_id = p_product_id
        and o.attribute_id = pa.attribute_id
        and (pr.price_ks is not null or pr.price_usd is not null)
    );
  if orphaned > 0 then
    raise exception '% attributes still price variants; clear their prices before removing them', orphaned;
  end if;

  delete from public.product_attributes
   where product_id = p_product_id
     and not exists (
       select 1 from jsonb_array_elements(p_rows) e
       where e->>'key' = (select a.key from public.attributes a where a.id = product_attributes.attribute_id)
     );

  for entry in select * from jsonb_array_elements(p_rows) loop
    select id into attribute_id from public.attributes where key = entry->>'key';
    if attribute_id is null then
      raise exception 'unknown attribute %', entry->>'key';
    end if;
    insert into public.product_attributes (product_id, attribute_id, sort_order, mode, default_value, customer_visible)
    values (
      p_product_id, attribute_id,
      coalesce((entry->>'sort_order')::int, 0),
      coalesce(nullif(entry->>'mode', ''), 'required'),
      nullif(entry->>'default_value', ''),
      coalesce((entry->>'customer_visible')::boolean, true)
    )
    on conflict (product_id, attribute_id) do update
      set sort_order = excluded.sort_order,
          mode = excluded.mode,
          default_value = excluded.default_value,
          customer_visible = excluded.customer_visible;
    applied := applied + 1;
  end loop;

  insert into public.product_configuration_history (product_id, entity, action, summary, actor)
  values (p_product_id, 'attribute', 'update', format('%s attributes assigned', applied), p_actor);

  return applied;
end;
$$;

grant execute on function public.save_product_attributes(uuid, jsonb, text) to authenticated;
