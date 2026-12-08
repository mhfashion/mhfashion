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

## 10. Audit of the existing implementation (2026-12-08)

### 10.1 The schema discrepancy, resolved

Two attribute models exist, and they are not the same tables:

* `0001_initial_schema.sql` created `attribute_types`, `attribute_values` (with `attribute_type_id`) and
  `product_attribute_types`.
* `0012_pricing_management.sql` created `attributes`, `product_attributes`, `product_variants`,
  `variant_options`, `variant_prices` — and a second `attribute_values` definition that **never ran**,
  because the table already existed from 0001. So on a live database that table only ever had the 0001
  shape (`attribute_type_id`), while `variant_options.attribute_id` pointed at `attributes`.

**Authoritative model:** 0012/0015 (`attributes` → `attribute_values.attribute_id` → `product_attributes`
→ `product_variants` → `variant_options` → `variant_prices`). The 0001 tables are the **legacy** shape and
stay in place, because `getProductOptionGroups()` still reads them.

`SQL/0015` now adds `attribute_values.attribute_id` before it uses it, and `SQL/0016` migrates the legacy
rows into the canonical model (attribute types → `attributes`, values → `attribute_id`, product links →
`product_attributes`) and adds `product_option_groups(product_id)`, which reads the canonical rows and
falls back to the legacy ones only when a product has none. That is the one call the storefront needs, and
it cannot blank a page while a catalogue is still being migrated.

### 10.2 Implementation map

| Feature | Source of truth today | Missing behaviour |
| --- | --- | --- |
| Product list, create, edit | `components/admin/AdminProducts.tsx` over `useAdminDemoData()` (browser store) | no Supabase read/write, no type-driven attribute columns |
| Product types | fixed `AdminProductCategory` union + `CATEGORY_POST_ATTRIBUTES` in `admin-demo-data.ts` | no rows, no create/archive, no capabilities |
| Attribute library | `data.attributeChain` in the browser store (`lib/admin-attributes.ts`) | no DB CRUD, no per-product override, no input types |
| Attribute values | `options` arrays on the chain entries | no value codes, images, colours, availability |
| Product ↔ attribute assignment | `productAttributeKeys()` / `productPricingAttributes()` in the browser store | no DB assignment, no per-product mode |
| Compatibility | `lib/attribute-rules.ts` (`cascadeAllows`, `cascadeOptions`) + `data.attributeCascade` | no product-specific rows, no AND/OR, no matrix UI, no server validation |
| Variants | `lib/pricing-variants.ts` (`variantRows`, `saveVariantChanges`) over `data.productPrices` | not generated from the DB assignment; no SKU/status |
| Prices | `variant_prices` (0012) read by `product_variant_prices()`; the admin screen edits the browser store | admin writes do not reach Supabase |
| Option boxes | `getProductOptionGroups()` (0001 tables) | not compatibility-aware, fixed cart keys |
| Variant lookup | `lib/variant-price.ts#findVariant` | matches a full map, but only the keys it knows |
| Cart | `lib/cart-items.ts` (`cartItemKey`, `variant.extras`) | already generic, nothing to change |

Files that will change as the remaining phases land: `AdminProducts.tsx`, `AdminAttributes.tsx`,
`AdminPricingManagement.tsx`, `lib/products.ts` (option groups), `lib/product-options.ts` (dynamic keys),
`components/ProductDetailClient.tsx` (rules-aware boxes), `lib/variant-price.ts` (dynamic match), and the
new screens for product types, the attribute library, the compatibility matrix, variants and inventory.

Files that must not change: `lib/pricing-variants.ts`'s price model (one manual price per full
combination), `lib/cart-items.ts`, the orders/delivery/inventory/settlement modules, the editor and its
mockups, the Header Bar.

### 10.3 The currency contract

`set_variant_price()` accepts one currency, `sellable_variants` requires both, and the Plan requires both
for a sellable variant. Nothing is changed in the database: a single currency is a **draft** price, and
three places agree that it is not sellable — `variantIsSellable()` (screen), `readinessReport()` (publish
check) and `publish_product_configuration()` (refuses an active variant with a missing price). The
storefront reads `product_variant_prices()` and shows "Missing price" instead of a number.

## 11. Phase 1b — what this change adds

* `lib/product-catalog.ts` — the server repository for product types, the attribute library, per-product
  assignment, compatibility rules, usage counts, archiving and variant generation. All validation is pure
  and exported (`validateProductTypeDraft`, `validateAttributeDraft`, `validateValueDraft`,
  `validateAssignment`, `validateCompatibilityDraft`, `detectCompatibilityCycle`), so the screens and the
  tests share one rule set. Multi-row writes go through the database functions, so they are one
  transaction.
* `POST/GET/PATCH/DELETE /api/admin/product-types` and `POST/GET/PATCH /api/admin/attributes`, both
  behind `authorizeAdmin` (guard before body read), rate limited (`adminRead` 60/min, `adminWrite`
  30/min), `Cache-Control: no-store`, `422` with the issue list for an invalid draft.
* `SQL/0016` — the legacy migration, `product_option_groups()`, `attribute_usage()`,
  `archive_attribute()`, `save_compatibility_rule()` (refuses a change that would orphan a priced
  variant) and `save_product_attributes()` (same guard when an attribute is removed).
* `tests/product-catalog.test.cjs` — the validators, the cycle detector, the migration's guarantees and
  the route wiring.

## 12. Installing on a database where 0012 never ran

The first attempt failed with `42P01: relation "public.attributes" does not exist`: the project's database
had `0001` (the legacy attribute tables) but not `0012`, so `attributes`, `product_variants`,
`variant_prices` and the rest were absent. `SQL/0015` now opens with a **prerequisites** section that
creates every object it depends on (`create table if not exists` for the 0012 base tables,
`create or replace` for `set_variant_price()`, `sellable_variants`, `product_variant_prices()`, and
`user_roles` + `is_super_admin()` only when 0007 is missing). Re-running it is safe: every table, index,
policy and seed is written idempotently, so a half-applied run can simply be repeated.

Order: `0015` → `0016`. `0016` creates the 0001 legacy tables empty when they are missing, so it also runs
in one pass on a fresh database.

The second run reached further and failed with `42703: column "sort_order" does not exist` on the
`attribute_values` index. That table is 0001's, so besides `attribute_id` it was also missing `sort_order`
and `enabled` (0012's definition never ran) while `product_configuration()` and the generator read them.
`0015` now adds every `attribute_values` column its functions use — `sort_order`, `enabled`, `code`,
`image_url`, `hex`, `availability`, `archived_at`, `metadata`, `updated_at` — before the index and the
functions that read them, and `tests/product-engine.test.cjs` pins the list and the order.

The third run failed with `42703: column a.parent_attribute_id does not exist` inside `compatible_values`: the
`applicable` CTE selected `id, logic, mode` but the match filter reads `a.parent_attribute_id`. The CTE now
selects it, and a test pins the pair. The same review pass found two more latent faults that would have
surfaced next: `resolve_variant_price` read fields off a `select * into` record that can be unassigned (no
price row, no pricing row), so it now uses scalar variables with `coalesce`; and the product-type link-update
read `products.product_type`, which only exists when 0002 ran, so it is wrapped in an existence check.

The fourth run failed with `42601: syntax error at or near "values"` at `values jsonb` in
`product_option_groups`'s `RETURNS TABLE`: `VALUES` is a reserved word, so it cannot name a column, and the two
`as values` aliases in the union branches were the same fault. The output column is now `option_values` in both
branches, and `tests/product-catalog.test.cjs` fails if an unquoted `values` identifier comes back.

## 13. Phase 2 — the first two screens, and the storefront reads the engine

**Screens.** `/admin/product-types` (`AdminProductTypes.tsx`) lists, creates, edits and archives product
types: name, stable code, display order, pricing mode and the eleven capability switches. `/admin/attribute-library`
(`AdminAttributeLibrary.tsx`) lists the shared library, adds an attribute (label, derived key, input type,
required), adds values to it, pauses/enables an attribute, and archives with the usage counts on screen
first — an attribute that still prices a variant is refused unless the admin confirms the counts it was
shown.

Both screens call the API through `lib/catalog-client.ts`, which sends the signed-in staff member's Supabase
access token; a 401 is reported as "Sign in with a staff Supabase account", never as a silent no-op. They
deliberately do **not** read `useAdminDemoData`: the engine tables are the source of truth.

**New routes.** `GET|DELETE /api/admin/attributes/usage?id=` returns `attribute_usage()` and performs the
archive (`force=1` when the counts were confirmed). Both routes authorize before they read anything,
rate limit, and answer `no-store`.

**Storefront.** `getProductOptionGroups()` now calls `product_option_groups(product_id)` first and maps the
rows with `optionGroupsFromEngine()` (`lib/product-options.ts`), which keeps each attribute's own key — a
phone cover priced on Brand / Model / Case Type shows those boxes with no code change. The 0001 tables are
still read when the function is absent, so a database that has not run `0016` keeps working.

**Still to build** (next phases): product → attribute assignment on the product screen, the compatibility
matrix, the variant generator and inventory, and the checkout's server-side variant re-validation.

## 14. Phase 3 — product configuration (assignment + compatibility)

`/admin/product-config` (`AdminProductConfig.tsx`) works on one catalogue product at a time. A product picker
lists the Supabase rows (`listAdminProducts`, with the type name and draft state); choosing one loads the
product's assignment, its compatibility rules and the whole attribute library in one request.

- **Assignment.** Every library attribute is a row: tick it to sell it, then set the behaviour (required /
  optional / hidden), the default value, whether customers see it, and its position — the table order is the
  order the product page shows. Saving sends the ticked rows to `save_product_attributes`, which refuses to
  drop an attribute that still prices a variant and reports the count.
- **Compatibility.** Pick a parent and a child attribute from the ticked ones, choose the logic (all / any)
  and what a broken rule does (restrict / require / hide), then tick the values each side may offer. The
  screen shows the saved rules for the pair and the whole list, so a rule is never invisible.
- **Route.** `GET /api/admin/product-config` answers the picker; `GET ?product=<uuid>` answers the
  configuration; `PUT` saves the assignment; `POST` saves a rule. All four authorize first, rate limit, and
  answer `no-store`; the product id is UUID-checked before it reaches a query.

Next: the variant generator and inventory, then the checkout's server-side re-validation.

## 15. Phase 4 — the variant generator and publishing

The configuration screen's **Variants** card is the last step of the loop: *Generate* calls
`generate_product_variants(product_id, actor)`, which reads the ticked attributes (and the compatibility
rules) and creates one variant per valid combination; *Publish* calls `publish_product_configuration`,
which supersedes the previous version and stores the snapshot (product, attributes, variants, prices,
rules, pricing) as the new published version.

The list itself comes from `product_configuration(product_id)` — the engine's own view — so the screen shows
the same combination text, SKU, both currencies and availability the storefront reads. A variant with a
missing price is marked **Missing** in red rather than shown as free, which is the same rule the Price Table
and `variantIsSellable` apply.

Both actions are `POST /api/admin/product-config` with `action: "generate" | "publish"`; the rule save keeps
`action: "rule"` as its default, so an older caller keeps working.

Still open: inventory (the engine has `inventory_movements` but `product_variants` has no stock column yet, so
stock needs a decision on where the level lives) and the checkout's server-side re-validation.

## 16. Phase 5 — stock, and the checkout's re-check

**Stock.** `SQL/0017_variant_stock.sql` puts the level on the variant (`stock_quantity`, `stock_tracking`,
`low_stock_threshold`), adds `adjust_variant_stock(variant, delta, reason, note, actor)` — which locks the
row, clamps at zero and writes the `inventory_movements` row in the same transaction — and
`variant_stock_state(variant)` for the storefront's sold-out read. The configuration screen shows a Stock
card per variant with the level, a signed change and the reason; until `0017` is run the card says so
(`stock-not-installed`) instead of showing every variant as empty.

**Checkout.** The cart is a browser snapshot, so `POST /api/catalog/variant` re-reads
`product_variant_prices(product_id)` and answers, per line, whether the combination is still offered, what
it costs now, and whether the cart's price has moved. `CheckoutClient.submit()` asks before it calls
`placeOrder` and refuses the order with one sentence per offending line. Only catalogue UUIDs are checked
(demo products are not in Supabase), and a deployment without a catalogue answers `configured: false` so the
checkout skips the check rather than claiming a pass it did not perform.

## 17. Phase 6 — the product page narrows with the rules

`getProductOptionRules(product.id)` reads the same `product_configuration(product_id)` payload the admin
screen uses and keeps only the rules (`parent`, `child`, `logic`, `mode`, `values[]`). `narrowOptionGroups`
in `lib/product-options.ts` applies them to the boxes:

- A rule acts once its **parent has a value**; a rule that does not list that value is not triggered.
- The child keeps only the values the rule marks `allowed`. Two rules on one child combine by their logic —
  `and` intersects, `or` unions — and a rule that would empty a box is ignored, because a blank box cannot
  be answered.
- Choosing a value runs the same pass in the same state update: a selection the rule just refused is
  cleared, and a box narrowed to a single value takes it, so the page never asks for an impossible choice.
- `[data-option-narrowed]` tells the customer a box is narrowed; the price, cart key and `missingOptionKeys`
  keep reading the full selection, so nothing downstream changes shape.

A database without the engine has no rules, the page shows every option, and nothing is claimed.
