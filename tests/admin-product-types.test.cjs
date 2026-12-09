const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const admin = loadModule("apps/web/src/lib/admin-demo-data.ts");
const types = loadModule("apps/web/src/lib/admin-product-types.ts");

const NOW = "2026-12-08T10:00:00.000Z";

function store() {
  return admin.createAdminDemoData(new Date(NOW));
}

test("a fresh store lists the things the shop sells, T-Shirt through Phone Cover", () => {
  const data = store();
  const names = data.productTypes.map((type) => type.name);
  for (const name of ["T-Shirt", "Kids T-Shirt", "Hoodie", "Polo", "Jersey", "Cap", "Cup", "Bag", "Phone Cover"]) {
    assert.ok(names.includes(name), `missing the ${name} type`);
  }
  assert.equal(new Set(names).size, names.length, "no duplicate type name");
  for (const type of data.productTypes) {
    assert.ok(admin.POST_CATEGORIES.includes(type.category), `${type.name} is priced as a real category`);
  }
});

test("every seed product lands under its type, Bag and Phone Cover apart", () => {
  const data = store();
  const of = (id) => data.products.filter((product) => admin.productTypeIdFor(product, data.productTypes) === id).map((product) => product.name);
  assert.deepEqual(of("type-bag"), ["Tote Bag"]);
  assert.deepEqual(of("type-phone-cover"), ["Phone Cover"]);
  assert.deepEqual(of("type-cup"), ["Ceramic Cup"]);
  assert.ok(of("type-t-shirt").includes("Classic T-shirt"));
  assert.equal(data.products.filter((product) => !admin.productTypeIdFor(product, data.productTypes)).length, 0, "no product is untyped");
});

test("a name is required, unique inside its line, and short", () => {
  const data = store();
  const draft = (over) => ({ ...types.emptyProductTypeDraft(), ...over });
  assert.match(types.productTypeIssues(draft({ name: " " }), data.productTypes).name, /2 characters/);
  assert.match(types.productTypeIssues(draft({ name: "Cup" }), data.productTypes).name, /already a MH Fashion product type/);
  assert.match(types.productTypeIssues(draft({ name: "cUp" }), data.productTypes).name, /already a MH Fashion product type/, "case does not matter");
  assert.deepEqual(types.productTypeIssues(draft({ name: "Cup", brand: "Nyein" }), data.productTypes), {}, "the other line may reuse a name");
  assert.match(types.productTypeIssues(draft({ name: "x".repeat(33) }), data.productTypes).name, /under 32/);
  assert.deepEqual(types.productTypeIssues(draft({ name: "Mug", category: "Nope" }), data.productTypes).category, "Pick what this type is priced as.");
  assert.deepEqual(types.productTypeIssues(draft({ name: "Mug" }), data.productTypes), {}, "a good draft has no issues");
});

test("adding a type creates the one product row the pricing engine needs", () => {
  const data = store();
  const result = types.addProductType(data, { id: "", name: "Mug", category: "Cup", note: "  Ceramic, 330 ml  " }, NOW);
  assert.deepEqual(result.issues, {});
  assert.equal(result.type.id, "type-mug");
  assert.equal(result.type.note, "Ceramic, 330 ml", "the note is trimmed");

  const added = result.data;
  const product = added.products.find((entry) => entry.typeId === "type-mug");
  assert.ok(product, "the type owns a product row");
  assert.equal(product.name, "Mug");
  assert.equal(product.category, "Cup");
  assert.deepEqual(product.sizes, ["One size"], "sizes follow the category");
  assert.equal(product.status, "Draft", "a new type is not on sale until it is priced");
  assert.deepEqual(added.productPricingAttributes[product.id], ["cupType", "capacity", "size"], "the cup preset is ticked");

  const rows = added.productPrices.filter((row) => row.productId === product.id);
  assert.ok(rows.length >= product.sizes.length, "one price row per combination and size");
  assert.equal(rows.length % product.sizes.length, 0, "every size is priced for every combination");
  assert.ok(rows.every((row) => row.options.size), "each row names its size");
  assert.equal(rows[0].priceUsd, null, "the dollar price is typed, never guessed");
  assert.ok(rows.every((row) => row.priceKs > 0), "the Ks price starts at the category seed");
  assert.equal(product.priceKs, Math.min(...rows.map((row) => row.priceKs)), "the product lists from its cheapest row");

  assert.equal(data.products.length, store().products.length, "the input store is untouched");
  assert.equal(data.productTypes.length, store().productTypes.length, "and so is its type list");
});

test("an apparel type gets the apparel size run and its preset", () => {
  const data = store();
  const result = types.addProductType(data, { id: "", name: "Long Sleeve", category: "T-Shirt", note: "" }, NOW);
  const product = result.data.products.find((entry) => entry.typeId === "type-long-sleeve");
  assert.deepEqual(product.sizes, ["S", "M", "L", "XL", "2XL"]);
  assert.ok(result.data.productPricingAttributes[product.id].includes("size"));
});

test("deleting a type takes its products and prices, unless an order names them", () => {
  const data = store();
  const added = types.addProductType(data, { id: "", name: "Mug", category: "Cup", note: "" }, NOW).data;
  const mugId = "product-mug";
  assert.ok(added.products.some((product) => product.id === mugId));

  const removed = types.removeProductType(added, "type-mug");
  assert.deepEqual(removed.issues, [], "the type leaves with its own product");
  assert.equal(removed.data.productTypes.some((type) => type.id === "type-mug"), false);
  assert.equal(removed.data.products.some((product) => product.id === mugId), false, "the product row goes too");
  assert.equal(removed.data.productPrices.some((row) => row.productId === mugId), false, "and its prices");
  assert.equal(mugId in (removed.data.productPricingAttributes ?? {}), false, "and its pricing preset");
  assert.equal(added.products.some((product) => product.id === mugId), true, "the input store is untouched");

  const ordered = {
    ...added,
    orders: [{
      ...added.orders[0],
      items: [{ ...added.orders[0].items[0], productId: mugId }],
    }],
  };
  const refused = types.removeProductType(ordered, "type-mug");
  assert.equal(refused.data, ordered, "a refusal writes nothing");
  assert.match(refused.issues[0], /is on 1 order/, "the paid order keeps its product");

  const single = { ...data, productTypes: [data.productTypes[0]] };
  assert.match(types.removeProductType(single, data.productTypes[0].id).issues[0], /at least one product type/);
});

test("renaming a type renames the product row it owns", () => {
  const data = store();
  const renamed = types.renameProductType(data, { id: "type-phone-cover", name: "Phone Case", category: "Accessory", note: "Slim" });
  assert.deepEqual(renamed.issues, {});
  const product = renamed.data.products.find((entry) => entry.typeId === "type-phone-cover");
  assert.equal(product.name, "Phone Case", "the card and the product cannot disagree");
  assert.equal(renamed.data.productTypes.find((type) => type.id === "type-phone-cover").note, "Slim");
});

test("a card reports the work: products, variants and what still needs a price", () => {
  const data = store();
  const cup = types.productTypeStats(data, data.productTypes.find((type) => type.id === "type-cup"));
  assert.equal(cup.products, 1);
  assert.ok(cup.variants >= 1);
  assert.equal(cup.priced + cup.missing, cup.variants);

  const fresh = types.addProductType(data, { id: "", name: "Mug", category: "Cup", note: "" }, NOW).data;
  const mug = types.productTypeStats(fresh, fresh.productTypes.find((type) => type.id === "type-mug"));
  assert.equal(mug.products, 1);
  assert.ok(mug.priced >= 1, "the combinations it was seeded with are priced");
  assert.equal(mug.priced + mug.missing, mug.variants);
  assert.equal(mug.missing, 0, "a new type opens fully priced in Ks, with the USD side left to type");
});

test("a stored type list is repaired on read", () => {
  const cleaned = admin.normalizeProductTypes([
    null,
    { id: "", name: "No id", category: "Cup" },
    { id: "type-x", name: "  ", category: "Cup" },
    { id: "type-y", name: "Mug", category: "Not a category" },
    { id: "type-z", name: " Mug ", category: "Cup" },
    { id: "type-z", name: "Mug again", category: "Cup" },
  ]);
  assert.deepEqual(cleaned.map((type) => type.id), ["type-z"]);
  assert.equal(cleaned[0].name, "Mug", "the name is trimmed");
  assert.deepEqual(admin.normalizeProductTypes(undefined), []);
});

test("the store keeps its types across a read, and an older store gains the seed list", () => {
  const data = store();
  assert.ok(admin.productTypesOf({ productTypes: undefined }).length > 0, "a store saved before types derives them");
  assert.equal(admin.productTypesOf({ productTypes: data.productTypes }).length, data.productTypes.length);
});

test("search finds a type by its name or by a product under it", () => {
  const data = store();
  const tote = data.productTypes.find((type) => type.id === "type-bag");
  const text = types.productTypeSearchText(tote, data);
  assert.match(text, /Bag/);
  assert.match(text, /Tote Bag/, "the products under the type are searchable");
});

test("the board keeps two lines: MH Fashion and Nyein", () => {
  const data = store();
  assert.deepEqual(data.productTypes.filter((type) => admin.brandOf(type) === "MH Fashion").map((type) => type.name),
    ["T-Shirt", "Kids T-Shirt", "Hoodie", "Polo", "Jersey", "Cap", "Cup", "Bag", "Phone Cover", "Accessory"],
    "the seed line is MH Fashion");
  assert.deepEqual(admin.productTypesForBrand(data.productTypes, "Nyein"), [], "Nyein starts empty, not with invented types");
  assert.equal(admin.brandOf({ brand: undefined }), "MH Fashion", "a type saved before the split belongs to MH Fashion");
  assert.equal(admin.brandOf({ brand: "Nyein" }), "Nyein");
});

test("a type added to Nyein stays on the Nyein line", () => {
  const data = store();
  const result = types.addProductType(data, { id: "", name: "Silk Scarf", brand: "Nyein", category: "Accessory", note: "" }, NOW);
  assert.deepEqual(result.issues, {});
  assert.equal(result.type.brand, "Nyein");
  assert.equal(result.type.id, "type-nyein-silk-scarf", "the id says which line it belongs to");
  const added = admin.productTypesForBrand(result.data.productTypes, "Nyein");
  assert.deepEqual(added.map((type) => type.name), ["Silk Scarf"]);
  assert.equal(admin.productTypesForBrand(result.data.productTypes, "MH Fashion").length, data.productTypes.length, "MH Fashion is untouched");

  const product = result.data.products.find((entry) => entry.typeId === result.type.id);
  assert.equal(product.brand, "Nyein", "the product row carries the line too, ready for sub_brand");
  assert.equal(product.status, "Draft");
});

test("every seed product records the line of its type", () => {
  const data = store();
  for (const product of data.products) {
    const type = data.productTypes.find((entry) => entry.id === admin.productTypeIdFor(product, data.productTypes));
    assert.equal(product.brand, admin.brandOf(type), `${product.name} follows its type's line`);
  }
  assert.ok(data.products.every((product) => product.brand === "MH Fashion"), "the seed catalogue is MH Fashion");
});

test("a stored type keeps its line through a read, and a missing one reads as MH Fashion", () => {
  const cleaned = admin.normalizeProductTypes([
    { id: "type-a", name: "Tee", category: "T-Shirt", brand: "Nyein" },
    { id: "type-b", name: "Mug", category: "Cup" },
  ]);
  assert.deepEqual(cleaned.map((type) => type.brand), ["Nyein", "MH Fashion"]);
});
