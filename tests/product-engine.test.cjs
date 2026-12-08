const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const engine = loadModule("apps/web/src/lib/product-engine.ts");
const sql = readFileSync(path.join(__dirname, "..", "SQL", "0015_product_configuration_engine.sql"), "utf8");

const value = (name, extra = {}) => ({ value: name, ...extra });
const fabric = {
  id: "attr-material",
  key: "material",
  label: "Fabric Type",
  values: [value("Combed Cotton"), value("Polyester"), value("CVC")],
};
const gsm = {
  id: "attr-gsm",
  key: "gsm",
  label: "GSM",
  values: [value("160"), value("180"), value("200"), value("220")],
};
// The owner's example table: Polyester stops at 180, CVC offers 180 and 200 only.
const gsmRule = {
  id: "rule-1",
  parent: "material",
  child: "gsm",
  logic: "and",
  mode: "restrict",
  values: [
    { side: "parent", value: "Polyester", allowed: true },
    { side: "child", value: "160", allowed: true },
    { side: "child", value: "180", allowed: true },
  ],
};
const cvcRule = {
  id: "rule-2",
  parent: "material",
  child: "gsm",
  logic: "and",
  mode: "restrict",
  values: [
    { side: "parent", value: "CVC", allowed: true },
    { side: "child", value: "180", allowed: true },
    { side: "child", value: "200", allowed: true },
  ],
};

test("the compatibility matrix filters a child attribute from its parent", () => {
  const rules = [gsmRule, cvcRule];
  const all = engine.compatibleValues(gsm, rules, {}).map((entry) => entry.value);
  assert.deepEqual(all, ["160", "180", "200", "220"], "nothing is narrowed before a parent is chosen");
  const polyester = engine.compatibleValues(gsm, rules, { material: "Polyester" }).map((entry) => entry.value);
  assert.deepEqual(polyester, ["160", "180"], "Polyester keeps only the GSM values it sells");
  const cvc = engine.compatibleValues(gsm, rules, { material: "CVC" }).map((entry) => entry.value);
  assert.deepEqual(cvc, ["180", "200"]);
  const cotton = engine.compatibleValues(gsm, rules, { material: "Combed Cotton" }).map((entry) => entry.value);
  assert.deepEqual(cotton, ["160", "180", "200", "220"]);
});

test("AND and OR rules read the selection the way the table does", () => {
  const twoParents = {
    id: "rule-3",
    parent: "material",
    child: "gsm",
    logic: "or",
    mode: "restrict",
    values: [
      { side: "parent", value: "Polyester" },
      { side: "parent", value: "CVC" },
      { side: "child", value: "180" },
    ],
  };
  const offered = engine.compatibleValues(gsm, [twoParents], { material: "CVC" }).map((entry) => entry.value);
  assert.deepEqual(offered, ["180"], "an OR rule fires on any listed parent value");
  const andRule = { ...twoParents, id: "rule-4", logic: "and" };
  const both = engine.compatibleValues(gsm, [andRule], { material: "CVC" }).map((entry) => entry.value);
  assert.deepEqual(both, ["160", "180", "200", "220"], "an AND rule needs every listed parent value, so it does not fire");
});

test("a hide rule removes only the values it lists", () => {
  const hide = {
    id: "rule-5",
    parent: "material",
    child: "gsm",
    mode: "hide",
    values: [
      { side: "parent", value: "Polyester" },
      { side: "child", value: "220" },
    ],
  };
  const offered = engine.compatibleValues(gsm, [hide], { material: "Polyester" }).map((entry) => entry.value);
  assert.deepEqual(offered, ["160", "180", "200"]);
});

test("unavailable and archived values are never offered", () => {
  const attribute = {
    id: "attr-color",
    key: "color",
    label: "Color",
    values: [
      value("Black"),
      value("White", { availability: "Out of Stock" }),
      value("Red", { archivedAt: "2026-01-01T00:00:00Z" }),
      value("Blue", { enabled: false }),
    ],
  };
  assert.deepEqual(engine.compatibleValues(attribute, [], {}).map((entry) => entry.value), ["Black"]);
});

test("a changed parent clears a child selection it no longer allows", () => {
  const rules = [gsmRule, cvcRule];
  const next = engine.reconcileSelection([fabric, gsm], rules, { material: "CVC", gsm: "220" });
  assert.equal(next.gsm, undefined, "220 is not sold with CVC, so the stale choice is dropped");
  const kept = engine.reconcileSelection([fabric, gsm], rules, { material: "Combed Cotton", gsm: "220" });
  assert.equal(kept.gsm, "220");
});

test("the generator emits only valid combinations, without duplicates", () => {
  const rules = [gsmRule, cvcRule];
  const combinations = engine.generateCombinations([fabric, gsm], rules);
  const signatures = combinations.map((combination) => engine.variantSignature(combination));
  assert.equal(new Set(signatures).size, signatures.length, "no duplicate signature");
  assert.ok(!combinations.some((combination) => combination.material === "Polyester" && combination.gsm === "200"));
  assert.ok(!combinations.some((combination) => combination.material === "CVC" && combination.gsm === "160"));
  // 4 cotton + 2 polyester + 2 CVC
  assert.equal(combinations.length, 8);
});

test("an optional attribute may be left unanswered, a hidden one is never generated", () => {
  const optional = { ...gsm, mode: "optional" };
  const combinations = engine.generateCombinations([fabric, optional], []);
  assert.ok(combinations.some((combination) => combination.material === "Black" || !combination.gsm));
  const hidden = { ...gsm, mode: "hidden" };
  const withoutHidden = engine.generateCombinations([fabric, hidden], []);
  assert.ok(withoutHidden.every((combination) => combination.gsm === undefined), "a hidden attribute is not a variant dimension");
});

test("the signature matches the SQL fingerprint", () => {
  assert.equal(engine.variantSignature({ size: "M", material: "Cotton" }), "material=Cotton|size=M");
  assert.match(sql, /string_agg\(key \|\| '=' \|\| value, '\|' order by key\)/, "SQL sorts by key and joins with |");
});

test("rule-based pricing adds surcharges and rounds, and a fixed price wins", () => {
  const rules = [
    { attribute: "gsm", value: "200", surchargeKs: 1000, surchargeUsd: 0.5 },
    { attribute: "size", value: "XL", surchargeKs: 500, surchargeUsd: 0.25 },
  ];
  const computed = engine.resolveVariantPrice({
    pricing: { mode: "rule", basePriceKs: 7000, basePriceUsd: 3.5, rounding: "nearest_100" },
    options: { gsm: "200", size: "XL" },
    rules,
  });
  assert.deepEqual(computed, { priceKs: 8500, priceUsd: 4.25 });
  const fixed = engine.resolveVariantPrice({
    pricing: { mode: "rule", basePriceKs: 7000, basePriceUsd: 3.5 },
    options: { gsm: "200" },
    rules,
    fixed: { priceKs: 9000, priceUsd: 4.5 },
  });
  assert.deepEqual(fixed, { priceKs: 9000, priceUsd: 4.5 }, "a fixed price overrides the calculation");
});

test("prices are never converted unless the policy is enabled", () => {
  const base = { mode: "rule", basePriceKs: 10000, basePriceUsd: 5 };
  assert.deepEqual(
    engine.resolveVariantPrice({ pricing: base, options: {} }),
    { priceKs: 10000, priceUsd: 5 },
    "the two currencies stay independent",
  );
  const converted = engine.resolveVariantPrice({
    pricing: { ...base, convertCurrency: true, exchangeRate: 2000 },
    options: {},
  });
  assert.deepEqual(converted, { priceKs: 10000, priceUsd: 5 });
});

test("a variant is sellable only when active, priced and available", () => {
  const base = { signature: "size=M", options: { size: "M" }, priceKs: 1000, priceUsd: 0.5 };
  assert.equal(engine.variantIsSellable(base), true);
  assert.equal(engine.variantIsSellable({ ...base, priceUsd: null }), false);
  assert.equal(engine.variantIsSellable({ ...base, status: "archived" }), false);
  assert.equal(engine.variantIsSellable({ ...base, availability: "Out of Stock" }), false);
  assert.equal(engine.variantIsSellable({ ...base, stockTracking: true, stockQuantity: 0 }), false);
  assert.equal(engine.variantIsSellable({ ...base, stockTracking: true, stockQuantity: 3 }), true);
});

test("the readiness checker names what blocks a publish", () => {
  const capabilities = { supports_editor: true, supports_print_areas: true, supports_inventory: true };
  const empty = engine.readinessReport({ product: { name: "" }, capabilities });
  assert.equal(engine.canPublish(empty), false);
  assert.ok(empty.some((issue) => issue.area === "product" && issue.status === "missing"));
  assert.ok(empty.some((issue) => issue.area === "editor" && issue.status === "missing"), "an editor type needs its profile");

  const ready = engine.readinessReport({
    product: { name: "Butterfly Effect" },
    capabilities,
    attributes: [fabric],
    variants: [{ signature: "material=Combed Cotton", options: { material: "Combed Cotton" }, priceKs: 20000, priceUsd: 9.5 }],
    editorConfigured: true,
    hasMockup: true,
  });
  assert.equal(engine.canPublish(ready), true, "a complete configuration publishes");

  const noEditor = engine.readinessReport({
    product: { name: "Tote Bag" },
    capabilities: { supports_editor: false },
    attributes: [fabric],
    variants: [{ signature: "material=Combed Cotton", options: { material: "Combed Cotton" }, priceKs: 20000, priceUsd: 9.5 }],
  });
  assert.equal(engine.canPublish(noEditor), true, "a purchasable, non-customizable type still publishes");
  assert.ok(noEditor.some((issue) => issue.area === "editor" && issue.status === "unsupported"));
});

test("capabilities are read, never guessed", () => {
  assert.equal(engine.productSupports({ supports_editor: true }, "supports_editor"), true);
  assert.equal(engine.productSupports({ supports_editor: false }, "supports_editor"), false);
  assert.equal(engine.productSupports(null, "supports_editor"), false);
  assert.ok(engine.PRODUCT_CAPABILITY_KEYS.includes("supports_custom_dimensions"));
  assert.ok(engine.INTEGRATION_TARGETS.includes("editor"));
  assert.ok(engine.ENGINE_INPUT_TYPES.includes("color_selector"));
  assert.equal(engine.engineCode("Fabric Type"), "fabric-type");
});

test("the migration creates the engine tables and the functions the app calls", () => {
  for (const table of [
    "product_types",
    "attribute_compatibility_rules",
    "attribute_compatibility_values",
    "product_pricing",
    "product_price_rules",
    "inventory_movements",
    "product_custom_fields",
    "product_custom_field_values",
    "product_integrations",
    "product_configuration_versions",
    "product_configuration_history",
  ]) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}`), `${table} is created`);
  }
  for (const fn of [
    "variant_signature",
    "compatible_values",
    "generate_product_variants",
    "resolve_variant_price",
    "publish_product_configuration",
    "archive_product",
    "product_configuration",
  ]) {
    assert.match(sql, new RegExp(`function public\\.${fn}\\(`), `${fn} exists`);
  }
  assert.match(sql, /alter table public\.products[\s\S]*?add column if not exists product_type_id/, "products gain a type");
  assert.match(sql, /on conflict \(code\) do nothing/, "the seeded types are re-runnable");
});

test("0015 installs the tables it depends on, so 0012 need not have run", () => {
  const creates = sql.indexOf("create table if not exists public.attributes (");
  const alters = sql.indexOf("add column if not exists attribute_id uuid references public.attributes");
  assert.ok(creates > -1, "attributes is created by 0015 itself");
  assert.ok(alters > creates, "and it exists before attribute_values references it");
  for (const table of [
    "product_attributes",
    "product_variants",
    "variant_options",
    "variant_prices",
    "product_availability",
    "option_availability",
    "price_history",
  ]) {
    assert.match(sql, new RegExp(`create table if not exists public[.]${table} [(]`), `${table} is bootstrapped`);
  }
  assert.match(sql, /create or replace function public[.]set_variant_price[(]/, "the price write is present");
  assert.match(sql, /create or replace view public[.]sellable_variants/, "the sellable view is present");
  assert.match(sql, /create or replace function public[.]product_variant_prices[(]/, "the storefront read is present");
  // `is_super_admin()` is only created when 0007 never ran, so an existing definition is never replaced.
  assert.match(sql, /if not exists [(]\s*select 1\s*from pg_proc p/, "the role helper is created conditionally");
});

test("compatible_values carries the parent id it matches on", () => {
  const body = sql.slice(sql.indexOf("create or replace function public.compatible_values("));
  const cte = body.slice(0, body.indexOf("matched as ("));
  assert.match(cte, /select r\.id, r\.logic, r\.mode, r\.parent_attribute_id/, "the CTE selects it");
  assert.match(body, /pa\.id = a\.parent_attribute_id/, "and the filter reads it from the same CTE");
});

test("0015 adds every attribute_values column its functions read", () => {
  // 0012's definition of this table never ran, so a live database only has 0001's three columns.
  const columns = [
    "attribute_id",
    "sort_order",
    "enabled",
    "code",
    "image_url",
    "hex",
    "availability",
    "archived_at",
    "metadata",
    "updated_at",
  ];
  for (const column of columns) {
    assert.match(
      sql,
      new RegExp(`add column if not exists ${column} `),
      `attribute_values.${column} is added before it is used`,
    );
  }
  const sortOrder = sql.indexOf("add column if not exists sort_order ");
  const index = sql.indexOf("attribute_values_attribute_idx on public.attribute_values (attribute_id, sort_order)");
  assert.ok(sortOrder > -1 && index > sortOrder, "the index is created after the column it needs");
});
