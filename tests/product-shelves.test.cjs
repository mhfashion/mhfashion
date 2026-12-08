const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const { fillShelf, isTeeProduct } = loadModule("apps/web/src/lib/product-shelves.ts");

const product = (id) => ({ id, name: id, slug: id });

test("only the tee kinds are kept out of the one-per-row list", () => {
  assert.equal(isTeeProduct({ productType: "T-Shirt" }), true);
  assert.equal(isTeeProduct({ productType: "Kids T-Shirt" }), true);
  assert.equal(isTeeProduct({ productType: "Tee" }), true);
  assert.equal(isTeeProduct({ productType: "tshirt" }), true);
  assert.equal(isTeeProduct({ productType: "Phone Cover" }), false);
  assert.equal(isTeeProduct({ productType: "Bag" }), false);
  assert.equal(isTeeProduct({ productType: "Cup" }), false);
  assert.equal(isTeeProduct({}), false, "a product without a type is not a tee");
});

test("a short shelf is filled from the next candidates", () => {
  const shelf = fillShelf([product("new-1")], [product("old-1"), product("old-2"), product("old-3")]);
  assert.deepEqual(shelf.map((item) => item.id), ["new-1", "old-1", "old-2", "old-3"]);
});

test("the shelf's own picks keep their place and never repeat", () => {
  const shelf = fillShelf(
    [product("new-1"), product("new-2")],
    [product("new-2"), product("new-1"), product("old-1")],
    3,
  );
  assert.deepEqual(shelf.map((item) => item.id), ["new-1", "new-2", "old-1"]);
});

test("a full shelf is not padded, and junk entries are skipped", () => {
  const full = fillShelf([product("a"), product("b"), product("c")], [product("d")], 3);
  assert.deepEqual(full.map((item) => item.id), ["a", "b", "c"]);
  const guarded = fillShelf([null, product("a")], [product("b")], 5);
  assert.deepEqual(guarded.map((item) => item.id), ["a", "b"]);
});

test("a row of one product type makes room for the other kinds in the catalogue", () => {
  const tee = (id) => ({ id, name: id, slug: id, productType: "T-Shirt" });
  const shelf = fillShelf(
    [tee("t1"), tee("t2"), tee("t3"), tee("t4"), tee("t5")],
    [tee("t6"), { id: "c1", name: "Skull Case", slug: "skull-case", productType: "Phone Cover" }],
    5,
  );
  assert.equal(shelf.length, 5);
  assert.ok(shelf.some((item) => item.productType === "Phone Cover"), "the row is still all T-shirts");
  assert.equal(shelf.at(-1).id, "c1", "the other kind lands in the last slot");
});

test("every kind gets one slot while the row still fills up", () => {
  const shelf = fillShelf(
    [{ id: "a", name: "a", slug: "a", productType: "T-Shirt" }],
    [
      { id: "b", name: "b", slug: "b", productType: "Bag" },
      { id: "c", name: "c", slug: "c", productType: "Cup" },
      { id: "d", name: "d", slug: "d", productType: "T-Shirt" },
    ],
    3,
  );
  assert.deepEqual(shelf.map((item) => item.productType), ["T-Shirt", "Bag", "Cup"]);
});

test("a catalogue of one kind is left alone", () => {
  const tee = (id) => ({ id, name: id, slug: id, productType: "T-Shirt" });
  const shelf = fillShelf([tee("t1"), tee("t2")], [tee("t3"), tee("t4")], 3);
  assert.deepEqual(shelf.map((item) => item.id), ["t1", "t2", "t3"]);
});

test("the home page fills both shelves instead of leaving a row half empty", () => {
  const page = readFileSync(path.join(__dirname, "..", "apps/web/src/app/page.tsx"), "utf8");
  assert.match(page, /const popular = fillShelf\(bestSellers, \[\.\.\.newArrivals, \.\.\.catalogue\]\)/);
  assert.match(page, /const fresh = fillShelf\(newArrivals, \[\.\.\.bestSellers, \.\.\.catalogue\]\)/);
  assert.match(page, /<ProductStrip products=\{fresh\} badges \/>/);
  assert.equal(/newArrivals\.length \? newArrivals : products/.test(page), false, "the one-card shelf is back");
});
