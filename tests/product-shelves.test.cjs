const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const { fillShelf } = loadModule("apps/web/src/lib/product-shelves.ts");

const product = (id) => ({ id, name: id, slug: id });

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

test("the home page fills both shelves instead of leaving a row half empty", () => {
  const page = readFileSync(path.join(__dirname, "..", "apps/web/src/app/page.tsx"), "utf8");
  assert.match(page, /const popular = fillShelf\(bestSellers, \[\.\.\.newArrivals, \.\.\.catalogue\]\)/);
  assert.match(page, /const fresh = fillShelf\(newArrivals, \[\.\.\.bestSellers, \.\.\.catalogue\]\)/);
  assert.match(page, /<ProductStrip products=\{fresh\} badges \/>/);
  assert.equal(/newArrivals\.length \? newArrivals : products/.test(page), false, "the one-card shelf is back");
});
