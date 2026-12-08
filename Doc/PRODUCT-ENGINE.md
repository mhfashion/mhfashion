# Universal Product Configuration Engine

One configuration engine for every product type. A T-shirt, a phone cover, a jersey, a bag and a cup are
rows in `product_types` with different capability profiles — never different tables, columns or
components.

This document is the architecture and the staged implementation plan for `Plan/PLAN.md` §4.5. It
describes what is shipped today and what each remaining phase changes.

## 1. What already existed (reused, not replaced)

`SQL/0012_pricing_management.sql` already owned the pricing half and keeps working untouched:

| Table / function | Role |
| --- | --- |
| `attributes`, `attribute_values` | the shared library, one row per value |
| `product_attributes` | which attributes a product prices |
| `product_variants` (+ `signature`) | one row per full combination, duplicates refused by the unique key |
| `variant_options` | the values that identify a variant |
| `variant_prices` | MMK + USD, stock, availability, version |
| `product_availability`, `option_availability` | product- and option-level switches |
| `price_history` | append-only price changes |
| `set_variant_price()` | transactional price write with a version check |
| `sellable_variants` view, `product_variant_prices()` | what the shop may show |

The admin screens `/admin/products`, `/admin/attributes`, `/admin/pricing` and `/admin/price-table`
keep working; they are switched over to the engine module by module, never rewritten in place.

## 2. What `SQL/0015_product_configuration_engine.sql` adds

Extensions in place (no rename, no drop, so nothing breaks):

* `products`: `product_type_id`, `sku`, `description`, `images`, `display_order`, `status`,
  `publication_status`, `published_at`, `archived_at`, `config_version`.
* `attributes`: `input_type`, `display_type`, `required`, `multi_select`, `default_value`, `validation`,
  `customer_visible`, `admin_only`, `archived_at`.
* `attribute_values`: `code`, `image_url`, `hex`, `availability`, `archived_at`, `metadata`.
* `product_attributes`: `mode` (`required` / `optional` / `hidden`), `default_value`, `display_style`,
  `validation`, `customer_visible`.
* `product_variants`: `sku`, `image_url`, `weight_grams`, `barcode`, `status`, `archived_at`.

New modules:

| Table | Role |
| --- | --- |
| `product_types` | code, name, capabilities, editor profile, layout, pricing mode, inventory policy |
| `attribute_compatibility_rules` / `_values` | the matrix: parent value(s) → allowed child values, AND/OR, restrict/require/hide |
| `product_pricing` | fixed or rule mode, base prices, rounding, optional exchange policy |
| `product_price_rules` | per-value surcharges (MMK and USD, typed separately) |
| `inventory_movements` | append-only stock changes |
| `product_custom_fields` / `_values` | metadata-driven fields, never a new column per field |
| `product_integrations` | which system each type is wired into, with status and mapping |
| `product_configuration_versions` | draft / published / superseded snapshots |
| `product_configuration_history` | audit trail (entity, action, before/after, actor) |

Functions: `variant_signature(jsonb)`, `compatible_values(product, child, selection)`,
`generate_product_variants(product, actor)`, `resolve_variant_price(variant)`,
`publish_product_configuration(product, actor)`, `archive_product(product, actor)` and
`product_configuration(product)` — the single read the storefront uses.

Seeded product types (re-runnable, `on conflict (code) do nothing`): T-Shirt, Kids T-Shirt, Hoodie, Polo,
Jersey, Cap, Cup, Bag, Phone Cover, Accessory, each with its capability profile. Existing `products` rows
are linked by `product_type` name and marked published, so nothing disappears from the shop.

## 3. Capabilities

Eleven keys, all optional booleans on `product_types.capabilities`:
`supports_customization`, `supports_editor`, `supports_mockup`, `supports_3d_preview`,
`supports_variants`, `supports_inventory`, `supports_print_areas`, `supports_svg`,
`supports_image_upload`, `supports_multiple_views`, `supports_custom_dimensions`.

A feature is available only when the type declares it. A type without `supports_editor` is sold as shown
and never appears in the editor; that is the "purchasable but not customizable" case, not an error.

`product_integrations` records the per-type wiring (website, product detail, listing, cart, checkout,
pricing, inventory, editor, mockup, canvas, orders, admin, preview) with `status` and `mapping`, so the
website and the editor ask instead of guessing.

## 4. Compatibility semantics

A rule is `(parent attribute, child attribute, logic, mode, values)`:

* `logic: "and"` — every listed parent value must be selected.
* `logic: "or"` — any listed parent value is enough.
* `mode: "restrict"` — the child offers **only** the values listed as allowed.
* `mode: "hide"` — the child removes the values listed.
* `mode: "require"` — nothing is removed; the attribute must be answered when the parent matches.

`compatible_values()` implements exactly this, and `lib/product-engine.ts#compatibleValues` mirrors it for
the screens, so the storefront, the admin grid and the generator cannot disagree. The owner's example
(Fabric Type → GSM):

| Fabric Type | 160 | 180 | 200 | 220 |
| --- | --- | --- | --- | --- |
| Combed Cotton | yes | yes | yes | yes |
| Polyester | yes | yes | yes | no |
| CVC | no | yes | yes | no |

A selection is revalidated whenever a parent changes (`reconcileSelection`): a child value the new parent
no longer allows is cleared instead of staying on screen.

## 5. Variants, pricing, stock

* `generate_product_variants()` walks the product's attributes in `product_attributes.sort_order`, keeps
  only offered values, filters each level through `compatible_values()`, keeps combinations that stop early
  for an `optional` attribute, and inserts a row per **new** `signature` (an existing combination is left
  alone). A hidden attribute is not a variant dimension.
* The signature is `key=value` pairs sorted by key, joined with `|` — the same string the app builds, so a
  combination generated on screen and one generated in the database collapse to one row.
* `resolve_variant_price()`: a fixed `variant_prices` row wins; otherwise `base + surcharges` per value,
  rounded by the product's rule (`nearest_100`, `nearest_500`, `nearest_1000`, `ceil_100`). MMK and USD are
  computed independently; conversion happens only when `product_pricing.convert_currency` is on and an
  exchange rate is set.
* Stock is variant-level (`stock_quantity`, `stock_tracking`, `low_stock_threshold`), with
  `inventory_movements` as the append-only ledger. A tracked variant at 0 is not sellable unless the
  product's `inventory_policy.allow_backorder` is true.

## 6. Publishing and readiness

`publish_product_configuration()` refuses a product whose active variants are missing a price, snapshots
the configuration into `product_configuration_versions` (superseding the previous published version), and
marks the product published. Historical order items keep their own snapshot, so publishing never rewrites
what a customer already bought.

`readinessReport()` in `lib/product-engine.ts` reports one status per area — product, attributes, variants,
pricing, inventory, editor, mockup, lifecycle — as `ready`, `warning`, `missing` or `unsupported`. Only
`missing`/`error` block a publish, so a type without editor support still ships.

## 7. Customer-facing contract

`product_configuration(product_id)` returns one JSON document: the product, its type (capabilities),
the customer-visible attributes with their offered values, the compatibility rules and the variants with
both prices, availability and stock. The storefront renders from that document — no product-specific
option list in the frontend.

The server must re-validate every submitted combination and price before an order is created: the variant
is looked up by its signature, the price is read from `variant_prices`/`resolve_variant_price()`, and the
client's numbers are never trusted.

## 8. Staged plan

| Phase | Scope | State |
| --- | --- | --- |
| 1 | `SQL/0015` schema, seeds, engine functions, `lib/product-engine.ts`, tests | **shipped** |
| 1b | Admin API (`/api/admin/product-types`, `/attributes`, `/compatibility`, `/variants`, `/pricing`) behind `authorizeAdmin` | next |
| 2 | Admin screens: Product Types, Attribute Library, Compatibility Matrix (visual grid), product workspace tabs | next |
| 3 | Variant generator screen (preview → generate → bulk edit SKU/status) | next |
| 4 | Pricing engine screen (fixed + rule), inventory movements screen | next |
| 5 | Customer API route + storefront option boxes from `product_configuration()`, checkout re-validation | next |
| 6 | Migration/backfill of the demo store, readiness panel, docs, deploy | next |

Each phase ships behind the existing admin guard and leaves the current screens working, so the shop can
keep selling while the engine takes over module by module.

## 9. Backward compatibility

* No existing column is renamed or dropped; 0012's functions, view and RPC stay.
* Products without a `product_type_id` keep selling exactly as before.
* `product_configuration()` returns an empty attribute list for an unconfigured product, which is the
  signal for the storefront to fall back to its current option source until that product is migrated.
* Archiving is a status change, never a delete: orders, designs and price history keep their references.
