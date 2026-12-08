const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const read = (relative) => readFileSync(path.join(__dirname, "..", relative), "utf8");
const validate = loadModule("apps/web/src/lib/variant-validate.ts");

const variant = (overrides = {}) => ({
  signature: "size=M",
  options: { size: "M", color: "Black" },
  size: "M",
  priceKs: 28000,
  priceUsd: 13.5,
  availability: "Available",
  ...overrides,
});

test("only a catalogue UUID is re-checkable", () => {
  assert.equal(validate.isCatalogProductId("4c9b7c2e-1f2a-4d3b-8a9e-0d1e2f3a4b5c"), true);
  assert.equal(validate.isCatalogProductId("p-1"), false);
  assert.equal(validate.isCatalogProductId(""), false);
  assert.equal(validate.isCatalogProductId(null), false);
});

test("a priced, available combination passes with no issue", () => {
  const check = validate.checkVariant("id", { size: "M", color: "Black" }, 28000, [variant()]);
  assert.equal(check.sellable, true);
  assert.equal(check.priceChanged, false);
  assert.equal(validate.variantCheckIssue(check, "Butterfly Effect"), null);
});

test("a combination the catalogue no longer offers is refused with its name", () => {
  const check = validate.checkVariant("id", { size: "3XL" }, 28000, [variant()]);
  assert.equal(check.sellable, false);
  assert.match(validate.variantCheckIssue(check, "Butterfly Effect"), /Butterfly Effect: this combination is not offered/);
});

test("an out-of-stock or unpriced combination is refused, never sold", () => {
  const outOfStock = validate.checkVariant("id", { size: "M" }, 28000, [variant({ availability: "Out of Stock" })]);
  assert.equal(outOfStock.sellable, false);
  assert.match(validate.variantCheckIssue(outOfStock, "X Marks"), /out of stock/i);
  const unpriced = validate.checkVariant("id", { size: "M" }, 28000, [variant({ priceUsd: null })]);
  assert.equal(unpriced.sellable, false);
});

test("a price edited while the cart sat there is caught", () => {
  const check = validate.checkVariant("id", { size: "M", color: "Black" }, 25000, [variant()]);
  assert.equal(check.sellable, true);
  assert.equal(check.priceChanged, true);
  assert.match(validate.variantCheckIssue(check, "Dreaming"), /price changed/);
  const noCartPrice = validate.checkVariant("id", { size: "M", color: "Black" }, null, [variant()]);
  assert.equal(noCartPrice.priceChanged, false, "a line without a price is not a change");
});

test("issues are one per line, in cart order", () => {
  const checks = [
    validate.checkVariant("a", { size: "3XL" }, 1, [variant()]),
    validate.checkVariant("b", { size: "M", color: "Black" }, 28000, [variant()]),
    validate.checkVariant("c", { size: "M" }, 28000, [variant({ availability: "Disabled" })]),
  ];
  const issues = validate.variantCheckIssues(checks, (id) => ({ a: "A", b: "B", c: "C" })[id]);
  assert.equal(issues.length, 2);
  assert.match(issues[0], /^A:/);
  assert.match(issues[1], /^C:/);
});

test("the cart line's option map carries every chosen value, extras included", () => {
  const options = validate.variantOptions({
    size: "M", color: "Black", material: "CVC", gsm: null, fit: null, sleeve: "Short Sleeve",
    extras: { print: "DTF" },
  });
  assert.deepEqual(options, {
    size: "M", color: "Black", material: "CVC", gsm: null, fit: null, sleeve: "Short Sleeve", print: "DTF",
  });
});

test("the route is public, rate limited and honest about a missing catalogue", () => {
  const route = read("apps/web/src/app/api/catalog/variant/route.ts");
  assert.match(route, /RATE_LIMITS\.catalogVariant/);
  assert.match(route, /configured: false/, "no catalogue is reported, not silently passed");
  assert.match(route, /MAX_ITEMS/, "the batch is capped");
  assert.match(route, /isCatalogProductId/, "only catalogue ids are checked");
  assert.doesNotMatch(route, /authorizeAdmin/, "the storefront has no session");
  assert.match(read("apps/web/src/lib/rate-limit.ts"), /catalogVariant: \{ limit: 60/);
});

test("the checkout asks the catalogue before it places the order", () => {
  const checkout = read("apps/web/src/components/CheckoutClient.tsx");
  const ask = checkout.indexOf("await requestVariantChecks(");
  const place = checkout.indexOf("placeOrder(current, draft)");
  assert.ok(ask > -1, "the checkout asks");
  assert.ok(ask < place, "and asks before it writes the order");
  assert.match(checkout, /variantCheckIssues\(/, "a refused line becomes a message");
  assert.match(checkout, /answer\?\.configured/, "a deployment without a catalogue skips the check");
});
