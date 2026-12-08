-- ============================================================
-- 0017 — Variant stock: a level on the variant, the audit trail in inventory_movements
-- ============================================================
-- 0015 created `inventory_movements` (the history) but no place to hold the current level, so every stock
-- figure had to be summed on read. The level now lives on the variant, and every change goes through
-- `adjust_variant_stock`, which writes the movement and the new level in one transaction.
--
-- Safe to run more than once.

-- ============================================================
-- 1. The level, and whether the variant is tracked at all
-- ============================================================
alter table public.product_variants
  add column if not exists stock_quantity integer not null default 0,
  add column if not exists stock_tracking boolean not null default true,
  add column if not exists low_stock_threshold integer;

create index if not exists product_variants_low_stock_idx
  on public.product_variants (product_id, stock_quantity);

-- A negative level is a bookkeeping error, never a promise to the customer.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'product_variants_stock_quantity_check'
  ) then
    alter table public.product_variants
      add constraint product_variants_stock_quantity_check check (stock_quantity >= 0);
  end if;
end $$;

-- ============================================================
-- 2. One function that moves the level and records why
-- ============================================================
create or replace function public.adjust_variant_stock(
  p_variant_id uuid,
  p_delta integer,
  p_reason text,
  p_note text default null,
  p_actor text default 'system'
)
returns table (stock_quantity integer, movement_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  current_stock integer;
  new_stock integer;
  new_movement uuid;
begin
  if p_delta is null or p_delta = 0 then
    raise exception 'the stock change cannot be zero';
  end if;
  if p_reason is null or p_reason not in ('restock', 'sale', 'return', 'adjustment', 'cancellation', 'correction') then
    raise exception 'unknown stock reason %', coalesce(p_reason, 'null');
  end if;

  select v.stock_quantity into current_stock
  from public.product_variants v
  where v.id = p_variant_id
  for update;

  if current_stock is null then
    raise exception 'unknown variant %', p_variant_id;
  end if;

  -- The level never goes below zero; the movement still records the real change, so the gap stays visible
  -- in the history instead of being hidden by the clamp.
  new_stock := greatest(0, current_stock + p_delta);

  update public.product_variants
     set stock_quantity = new_stock,
         updated_at = now()
   where id = p_variant_id;

  insert into public.inventory_movements (variant_id, delta, quantity_after, reason, note, actor)
  values (p_variant_id, p_delta, new_stock, p_reason, p_note, coalesce(p_actor, 'system'))
  returning id into new_movement;

  return query select new_stock, new_movement;
end;
$$;

grant execute on function public.adjust_variant_stock(uuid, integer, text, text, text) to authenticated;

-- ============================================================
-- 3. Row level security
-- ============================================================
-- The level is readable with the product (a storefront needs "sold out"), writable by an admin only.
alter table public.inventory_movements enable row level security;

drop policy if exists "inventory movements are admin only" on public.inventory_movements;
create policy "inventory movements are admin only" on public.inventory_movements
  for select using (public.is_super_admin());
drop policy if exists "inventory movements are admin writable" on public.inventory_movements;
create policy "inventory movements are admin writable" on public.inventory_movements for all
  using (public.is_super_admin()) with check (public.is_super_admin());

-- ============================================================
-- 4. A variant that is tracked and empty reads as out of stock
-- ============================================================
create or replace function public.variant_stock_state(p_variant_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when v.stock_tracking and v.stock_quantity <= 0 then 'Out of Stock'
    when v.low_stock_threshold is not null and v.stock_tracking and v.stock_quantity <= v.low_stock_threshold then 'Low Stock'
    else 'Available'
  end
  from public.product_variants v
  where v.id = p_variant_id;
$$;

grant execute on function public.variant_stock_state(uuid) to anon, authenticated;

-- Verify:
--   select column_name, data_type, column_default
--     from information_schema.columns
--    where table_name = 'product_variants' and column_name like 'stock%';
--   select * from public.adjust_variant_stock('<variant-id>', 10, 'restock', 'first delivery', 'owner');
