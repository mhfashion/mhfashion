const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const options = loadModule("apps/web/src/lib/product-options.ts");
const read = (relative) => readFileSync(path.join(__dirname, "..", relative), "utf8");

const groups = [
  { key: "print", label: "Print Method", options: ["DTF", "Sublimation"] },
  { key: "material", label: "Fabric Type", options: ["Combed Cotton", "Polyester", "CVC"] },
  { key: "size", label: "Size", options: ["S", "M", "L"] },
];

const sublimationRule = {
  parent: "print",
  child: "material",
  logic: "and",
  mode: "restrict",
  values: [
    { side: "parent", value: "Sublimation", allowed: true },
    { side: "child", value: "Polyester", allowed: true },
  ],
};

test("a rule narrows its child once the parent is chosen", () => {
  const narrowed = options.narrowOptionGroups(groups, [sublimationRule], { print: "Sublimation" });
  assert.deepEqual(narrowed[1].options, ["Polyester"]);
  assert.deepEqual(narrowed[0].options, ["DTF", "Sublimation"], "the parent is untouched");
  assert.deepEqual(narrowed[2].options, ["S", "M", "L"], "an unrelated box is untouched");
});

test("nothing is narrowed until the parent has a value", () => {
  const narrowed = options.narrowOptionGroups(groups, [sublimationRule], {});
  assert.deepEqual(narrowed[1].options, ["Combed Cotton", "Polyester", "CVC"]);
});

test("a parent value the rule does not list does not trigger it", () => {
  const narrowed = options.narrowOptionGroups(groups, [sublimationRule], { print: "DTF" });
  assert.deepEqual(narrowed[1].options, ["Combed Cotton", "Polyester", "CVC"]);
});

test("two and-rules intersect, two or-rules union", () => {
  const andRules = [
    { ...sublimationRule, values: [...sublimationRule.values, { side: "child", value: "CVC", allowed: true }] },
    { ...sublimationRule, values: [{ side: "parent", value: "Sublimation", allowed: true }, { side: "child", value: "Polyester", allowed: true }] },
  ];
  const andNarrowed = options.narrowOptionGroups(groups, andRules, { print: "Sublimation" });
  assert.deepEqual(andNarrowed[1].options, ["Polyester"], "intersection of Polyester/CVC and Polyester");

  const orRules = [
    { ...sublimationRule, logic: "or", values: [{ side: "parent", value: "Sublimation", allowed: true }, { side: "child", value: "Polyester", allowed: true }] },
    { ...sublimationRule, logic: "or", values: [{ side: "parent", value: "Sublimation", allowed: true }, { side: "child", value: "CVC", allowed: true }] },
  ];
  const orNarrowed = options.narrowOptionGroups(groups, orRules, { print: "Sublimation" });
  assert.deepEqual(orNarrowed[1].options, ["Polyester", "CVC"], "union keeps the catalogue order");
});

test("a rule that would empty a box is ignored", () => {
  const impossible = { ...sublimationRule, values: [{ side: "parent", value: "Sublimation", allowed: true }, { side: "child", value: "Silk", allowed: true }] };
  const narrowed = options.narrowOptionGroups(groups, [impossible], { print: "Sublimation" });
  assert.deepEqual(narrowed[1].options, ["Combed Cotton", "Polyester", "CVC"], "an unanswerable box keeps every option");
});

test("a selection the rule has just refused is reported so the page can clear it", () => {
  const narrowed = options.narrowOptionGroups(groups, [sublimationRule], { print: "Sublimation", material: "CVC" });
  assert.deepEqual(options.invalidSelectionKeys(narrowed, { print: "Sublimation", material: "CVC" }), ["material"]);
  assert.deepEqual(options.invalidSelectionKeys(narrowed, { print: "Sublimation", material: "Polyester" }), []);
});

test("no rules means the boxes are handed back unchanged", () => {
  assert.deepEqual(options.narrowOptionGroups(groups, null, { print: "Sublimation" }), groups);
  assert.deepEqual(options.narrowOptionGroups(groups, [], {}), groups);
});

test("the product page reads the rules and narrows with them", () => {
  const page = read("apps/web/src/app/products/[slug]/page.tsx");
  assert.match(page, /getProductOptionRules\(product\.id\)/, "the page asks for the rules");
  assert.match(page, /optionRules=\{optionRules\}/, "and hands them to the client");
  const client = read("apps/web/src/components/ProductDetailClient.tsx");
  assert.match(client, /narrowOptionGroups\(optionGroups, optionRules, selection\)/, "the boxes are narrowed");
  assert.match(client, /visibleGroups\.map/, "the narrowed groups are the ones rendered");
  assert.match(client, /data-option-narrowed/, "the customer is told a box is narrowed");
  const products = read("apps/web/src/lib/products.ts");
  assert.match(products, /rpc\("product_configuration", \{ p_product_id: productId \}\)/, "one engine call");
  assert.match(products, /rules/, "the rules come from the engine payload");
});
