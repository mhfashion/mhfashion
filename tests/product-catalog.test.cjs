const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const catalog = loadModule("apps/web/src/lib/product-catalog.ts");
const read = (relativePath) => readFileSync(path.join(__dirname, "..", relativePath), "utf8");
const sql = read("SQL/0016_reconcile_attribute_schema.sql");
const engineSql = read("SQL/0015_product_configuration_engine.sql");
const typeRoute = read("apps/web/src/app/api/admin/product-types/route.ts");
const attributeRoute = read("apps/web/src/app/api/admin/attributes/route.ts");

test("a product type draft needs a name and a stable, unique code", () => {
  assert.deepEqual(catalog.validateProductTypeDraft({ code: "cap", name: "Cap" }), []);
  const missing = catalog.validateProductTypeDraft({ code: "", name: "" });
  assert.deepEqual(missing.map((issue) => issue.field).sort(), ["code", "name"]);
  const badCode = catalog.validateProductTypeDraft({ code: "Phone Cover", name: "Phone Cover" });
  assert.ok(badCode.some((issue) => issue.field === "code"), "a code is lower-case and dashed");
  const duplicate = catalog.validateProductTypeDraft({ code: "t-shirt", name: "Tee" }, ["t-shirt"]);
  assert.ok(duplicate.some((issue) => /already used/.test(issue.message)));
  assert.equal(catalog.catalogKey("Fabric Type"), "fabric-type");
  assert.equal(catalog.catalogKey("MH Cuttings"), "mh-cuttings");
});

test("an attribute draft keeps its key stable and unique", () => {
  assert.deepEqual(catalog.validateAttributeDraft({ key: "collar", label: "Collar" }), []);
  assert.ok(catalog.validateAttributeDraft({ key: "", label: "" }).length === 2);
  assert.ok(
    catalog.validateAttributeDraft({ key: "size", label: "Size" }, ["size"]).some((issue) => /already exists/.test(issue.message)),
  );
  assert.ok(
    catalog.validateAttributeDraft({ key: "size", label: "Size", inputType: "hologram" }, [], ["dropdown", "color_selector"]).some(
      (issue) => issue.field === "inputType",
    ),
  );
});

test("a value draft refuses a repeat and a malformed colour", () => {
  assert.deepEqual(catalog.validateValueDraft({ value: "CVC" }), []);
  assert.ok(catalog.validateValueDraft({ value: "CVC" }, ["CVC"]).length === 1);
  assert.ok(catalog.validateValueDraft({ value: "Red", hex: "red" }).some((issue) => issue.field === "hex"));
  assert.deepEqual(catalog.validateValueDraft({ value: "Red", hex: "#FF0000" }), []);
});

test("assignment rows must be known, unique and never a hidden default", () => {
  const rows = [
    { key: "size", mode: "required", sortOrder: 0, defaultValue: null, customerVisible: true },
    { key: "color", mode: "optional", sortOrder: 1, defaultValue: "Black", customerVisible: true },
  ];
  assert.deepEqual(catalog.validateAssignment(rows, ["size", "color", "material"]), []);
  const problems = catalog.validateAssignment(
    [
      ...rows,
      { key: "color", mode: "required", sortOrder: 2, defaultValue: null, customerVisible: true },
      { key: "unknown", mode: "required", sortOrder: 3, defaultValue: null, customerVisible: true },
      { key: "material", mode: "hidden", sortOrder: 4, defaultValue: "Cotton", customerVisible: false },
    ],
    ["size", "color", "material"],
  );
  assert.equal(problems.filter((issue) => /assigned twice/.test(issue.message)).length, 1);
  assert.ok(problems.some((issue) => /Unknown attribute/.test(issue.message)));
  assert.ok(problems.some((issue) => /hidden attribute cannot take a customer default/.test(issue.message)));
  assert.ok(catalog.validateAssignment([], ["size"]).some((issue) => issue.field === "rows"));
});

test("the compatibility graph refuses a self-reference and a loop", () => {
  assert.equal(catalog.detectCompatibilityCycle([{ parent: "material", child: "gsm" }]), null);
  assert.equal(catalog.detectCompatibilityCycle([{ parent: "material", child: "material" }]), "material");
  assert.equal(
    catalog.detectCompatibilityCycle([
      { parent: "print", child: "material" },
      { parent: "material", child: "gsm" },
      { parent: "gsm", child: "print" },
    ]),
    "print",
  );
});

test("a compatibility draft is validated before it reaches the database", () => {
  const base = {
    parent: "material",
    child: "gsm",
    values: [
      { side: "parent", value: "Polyester" },
      { side: "child", value: "160" },
      { side: "child", value: "180" },
    ],
  };
  assert.deepEqual(catalog.validateCompatibilityDraft(base), []);
  assert.ok(
    catalog.validateCompatibilityDraft({ ...base, child: "material" }).some((issue) => /cannot depend on itself/.test(issue.message)),
  );
  assert.ok(
    catalog.validateCompatibilityDraft({ ...base, values: [{ side: "child", value: "160" }] }).some((issue) =>
      /at least one parent value/.test(issue.message),
    ),
  );
  assert.ok(
    catalog
      .validateCompatibilityDraft({
        ...base,
        values: [
          { side: "parent", value: "Polyester" },
          { side: "child", value: "160", allowed: false },
        ],
      })
      .some((issue) => /would hide the attribute/.test(issue.message)),
  );
  assert.ok(
    catalog.validateCompatibilityDraft({ ...base, parentValues: ["Combed Cotton"], childValues: ["160", "180"] }).some((issue) =>
      /Not a parent value/.test(issue.message),
    ),
  );
  assert.ok(
    catalog
      .validateCompatibilityDraft({
        ...base,
        existingEdges: [
          { parent: "gsm", child: "print" },
          { parent: "print", child: "material" },
        ],
      })
      .some((issue) => /loop through/.test(issue.message)),
  );
});

test("engine option rows become page groups with their own keys", () => {
  const options = loadModule("apps/web/src/lib/product-options.ts");
  const groups = options.optionGroupsFromEngine([
    { attribute_key: "brand", label: "Brand", option_values: [{ value: "Apple" }, { value: "Samsung" }] },
    { attribute_key: "case-type", label: "Case Type", option_values: [{ value: "Slim" }, { value: "Slim" }, { value: " " }] },
    { attribute_key: null, label: "Fabric Type", option_values: [{ value: "CVC" }] },
    { attribute_key: "empty", label: "Empty", option_values: [] },
  ]);
  assert.deepEqual(groups.map((group) => group.key), ["brand", "case-type", "material"]);
  assert.deepEqual(groups[1].options, ["Slim"], "duplicates and blanks are dropped");
  assert.equal(groups[2].key, "material", "a row without a key falls back to the name mapping");
  assert.equal(options.optionGroupsFromEngine(null).length, 0);
  assert.equal(options.optionGroupsFromEngine([]).length, 0);
});

test("the reconciliation migration maps the legacy tables into the engine model", () => {
  assert.match(sql, /insert into public\.attributes \(key, label, sort_order\)/, "attribute_types become attributes");
  assert.match(sql, /update public\.attribute_values av\s+set attribute_id = a\.id/, "legacy values get attribute_id");
  assert.match(sql, /insert into public\.product_attributes \(product_id, attribute_id, sort_order, mode\)/, "links are copied");
  assert.match(sql, /create or replace function public\.product_option_groups\(/, "the storefront has one read");
  assert.match(sql, /where not exists \(select 1 from canonical\)/, "the legacy branch is only a fallback");
  assert.match(sql, /create or replace function public\.save_compatibility_rule\(/, "rules save transactionally");
  assert.match(sql, /priced variants would fall outside the new rule/, "a save cannot orphan a priced variant");
  assert.match(sql, /attributes still price variants; clear their prices before removing them/, "assignment cannot orphan one");
  assert.match(sql, /create or replace function public\.attribute_usage\(/, "the admin can see what a change touches");
  assert.match(sql, /create or replace function public\.archive_attribute\(/, "archiving is the safe delete");
  assert.match(engineSql, /add column if not exists attribute_id uuid references public\.attributes/, "0015 prepares attribute_values");
});

test("the reconciliation SQL never uses a reserved word as an identifier", () => {
  // `values` is reserved: `values jsonb` in RETURNS TABLE and `as values` are both syntax errors (42601).
  assert.doesNotMatch(sql, /\bas values\b/, "no unquoted `values` alias");
  assert.doesNotMatch(sql, /^\s*values (jsonb|text|uuid)/m, "no `values` column");
  assert.match(sql, /option_values jsonb/, "the option list is called option_values");
  assert.equal((sql.match(/as option_values/g) || []).length, 2, "both union branches alias it");
});

test("the admin routes authorize before they read a body", () => {
  for (const route of [typeRoute, attributeRoute]) {
    const guard = route.indexOf("await authorizeAdmin(");
    const body = route.indexOf("await request.json()");
    assert.ok(guard > -1, "the route is guarded");
    assert.ok(body === -1 || guard < body, "the guard runs before the body is parsed");
    assert.match(route, /Cache-Control": "no-store"/, "an admin answer is never cached");
  }
  assert.match(typeRoute, /result\.issues\.length > 0 \? 422/, "an invalid draft answers 422");
  assert.match(typeRoute, /issues: result\.issues/, "and carries the issues the screen shows");
  assert.match(attributeRoute, /kind === "value"/, "a value is created through the attribute route");
});

test("the service-role key never reaches a client component", () => {
  const files = [
    "apps/web/src/lib/product-catalog.ts",
    "apps/web/src/app/api/admin/product-types/route.ts",
    "apps/web/src/app/api/admin/attributes/route.ts",
  ];
  for (const file of files) {
    const source = read(file);
    assert.doesNotMatch(source, /^"use client"/m, `${file} is server only`);
  }
  const catalogSource = read("apps/web/src/lib/product-catalog.ts");
  assert.match(catalogSource, /SUPABASE_SERVICE_ROLE_KEY/, "the repository reads it on the server");
  assert.doesNotMatch(catalogSource, /NEXT_PUBLIC_SUPABASE_SERVICE/, "it is never a public variable");
});
