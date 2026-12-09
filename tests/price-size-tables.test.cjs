const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const admin = loadModule("apps/web/src/lib/admin-demo-data.ts");
const tables = loadModule("apps/web/src/lib/price-size-tables.ts");
const shop = loadModule("apps/web/src/lib/variant-price.ts");

const NOW = "2026-12-08T10:00:00.000Z";
const read = (path) => readFileSync(join(__dirname, "..", path), "utf8");

function store() {
  return admin.createAdminDemoData(new Date(NOW));
}

const tee = (data) => data.products.find((product) => product.name === "Classic T-shirt");

test("a T-shirt gets one table per size, in the product's own size order", () => {
  const data = store();
  const product = tee(data);
  const built = tables.sizeTables(data, product);
  assert.deepEqual(built.map((table) => table.size), product.sizes, "the tables follow the product's sizes");
  assert.ok(built.length >= 4, `a T-shirt has several sizes (got ${built.length})`);
  for (const table of built) {
    assert.ok(table.rows.length > 0, `${table.size} has rows`);
    assert.ok(table.rows.every((row) => row.size === table.size), `${table.size} holds only its own size`);
    assert.equal(table.priced + table.missing, table.rows.length);
    assert.equal(table.open + table.closed, table.rows.length);
  }
});

test("a one-size product gets a single table", () => {
  const data = store();
  const cup = data.products.find((product) => product.name === "Ceramic Cup");
  const built = tables.sizeTables(data, cup);
  assert.equal(built.length, 1);
  assert.equal(built[0].size, "One size");
  assert.equal(tables.sizeTableTitle("One size"), "One size", "the title does not double the word");
  assert.equal(tables.sizeTableTitle("S"), "S size");
  assert.equal(tables.sizeTableTitle("2XL"), "2XL size");
});

test("the columns are DTF, Fabric Type, Knit Structure, MH Cuttings, GSM and Color", () => {
  const data = store();
  const product = tee(data);
  const labels = tables.sizeTableColumns(data, product).map((column) => column.label);
  assert.deepEqual(labels, ["Print Method", "Fabric Type", "Knit Structure", "MH Cuttings", "GSM", "Color"]);
  assert.equal(labels.includes("Size"), false, "the size is the table, not a column");
});

test("Add row adds a combination that was missing, and refuses a duplicate", () => {
  const data = store();
  const product = tee(data);
  const size = "S";
  const before = tables.sizeTableRows(data, product, size);
  const next = tables.nextSizeRowOptions(data, product, size);
  assert.ok(next, "there is a combination left to add");
  const added = tables.addSizeRow(data, product, size, next, "Admin", NOW);
  assert.equal(added.issue, undefined);
  const after = tables.sizeTableRows(added.data, product, size);
  assert.equal(after.length, before.length + 1, "the table grew by one row");
  const fresh = after.find((row) => row.key === added.key);
  assert.ok(fresh, "the new row is in the table");
  assert.equal(fresh.priceKs, null, "it starts without a price");
  assert.equal(fresh.availability, "Available");

  const again = tables.addSizeRow(added.data, product, size, next, "Admin", NOW);
  assert.match(again.issue ?? "", /already has a row/);
});

test("Delete row removes it from the table and from the stored prices", () => {
  const data = store();
  const product = tee(data);
  const size = "M";
  const [first] = tables.sizeTableRows(data, product, size);
  const removed = tables.deleteSizeRow(data, product, first);
  const after = tables.sizeTableRows(removed, product, size);
  assert.equal(after.length, tables.sizeTableRows(data, product, size).length - 1);
  assert.equal(after.some((row) => row.key === first.key), false, "the row is gone");
  assert.equal(removed.productPrices.some((row) => row.size === size && row.productId === product.id && !row.priceKs), false, "no orphan left behind");
});

test("the size switch closes every row of that table and opens them again", () => {
  const data = store();
  const product = tee(data);
  const size = "L";
  const rows = tables.sizeTableRows(data, product, size);
  const closed = tables.setSizeRowsAvailability(data, product, rows, "Disabled", "Admin", NOW);
  assert.equal(closed.applied, rows.length, "every row of the size changed");
  assert.equal(tables.sizeTableRows(closed.data, product, size).every((row) => row.availability === "Disabled"), true);
  assert.equal(tables.sizeTables(closed.data, product).find((table) => table.size === size).enabled, false, "the table reads closed");
  const history = closed.data.priceHistory.filter((entry) => entry.scopeId === product.id && entry.newAvailability === "Disabled");
  assert.ok(history.length >= rows.length, "each switch is recorded");

  const reopened = tables.setSizeRowsAvailability(closed.data, product, tables.sizeTableRows(closed.data, product, size), "Available", "Admin", NOW);
  assert.equal(tables.sizeTableRows(reopened.data, product, size).every((row) => row.availability === "Available"), true);
});

test("a single row can be closed without touching its neighbours", () => {
  const data = store();
  const product = tee(data);
  const size = "S";
  const rows = tables.sizeTableRows(data, product, size);
  const [one, ...rest] = rows;
  const result = tables.setSizeRowsAvailability(data, product, [one], "Disabled", "Admin", NOW);
  const after = tables.sizeTableRows(result.data, product, size);
  assert.equal(after.find((row) => row.key === one.key).availability, "Disabled");
  assert.ok(after.filter((row) => row.key !== one.key).every((row) => row.availability === "Available"), "the others stay open");
  assert.equal(rest.length, after.length - 1);
});

test("closing a size removes its values from the shop's option boxes", () => {
  const variants = [
    { signature: "S|Red", options: { size: "S", color: "Red" }, size: "S", priceKs: 25000, priceUsd: 12, availability: "Available" },
    { signature: "M|Red", options: { size: "M", color: "Red" }, size: "M", priceKs: 26000, priceUsd: 12.5, availability: "Disabled" },
    { signature: "M|Blue", options: { size: "M", color: "Blue" }, size: "M", priceKs: 26000, priceUsd: 12.5, availability: "Available" },
  ];
  const available = shop.availableOptionValues(variants);
  assert.deepEqual(available.size, ["S", "M"], "M still has an open row");
  assert.deepEqual(available.color, ["Red", "Blue"]);

  const groups = [
    { key: "size", label: "Size", options: ["S", "M", "L"] },
    { key: "color", label: "Color", options: ["Red", "Blue", "Green"] },
  ];
  const filtered = shop.filterOptionGroups(groups, available);
  assert.deepEqual(filtered[0].options, ["S", "M"], "a size with no open row is not offered");
  assert.deepEqual(filtered[1].options, ["Red", "Blue"], "a colour with no open row is not offered");
});

test("a product with nothing sellable keeps every box, and no variants means no filtering", () => {
  assert.equal(shop.availableOptionValues([]), null);
  assert.equal(shop.availableOptionValues(null), null);
  const closed = [
    { signature: "S|Red", options: { size: "S", color: "Red" }, size: "S", priceKs: 25000, priceUsd: 12, availability: "Disabled" },
  ];
  assert.equal(shop.availableOptionValues(closed), null, "nothing is on sale, so nothing is filtered away");
  const groups = [{ key: "size", label: "Size", options: ["S", "M"] }];
  assert.deepEqual(shop.filterOptionGroups(groups, null), groups);
});

test("the pricing screen renders the size tables and their controls", () => {
  const source = read("apps/web/src/components/admin/AdminOptionsPricing.tsx");
  for (const marker of [
    "data-price-size-table",
    "data-price-size-toggle",
    "data-price-size-add",
    "data-price-add-confirm",
    "data-price-row-toggle",
    "data-price-row-delete",
    "sizeTableTitle",
  ]) {
    assert.ok(source.includes(marker), `the screen is missing ${marker}`);
  }
  assert.match(source, /toggleSize\(/, "the table switch writes through setSizeRowsAvailability");
  assert.match(source, /removeRow\(/, "delete removes the row");
  assert.match(source, /confirmAdd\(/, "Add row writes a new combination");
});

test("the product page filters its option boxes by what is still sellable", () => {
  const source = read("apps/web/src/components/ProductDetailClient.tsx");
  assert.match(source, /filterOptionGroups\(/);
  assert.match(source, /availableOptionValues\(product\.variants\)/);
});

test("a saved row is written by its own columns, never merged into the size's first row", () => {
  const data = store();
  const product = tee(data);
  const size = "M";
  const base = tables.sizeTableRows(data, product, size)[0];
  const next = tables.nextSizeRowOptions(data, product, size);
  const added = tables.addSizeRow(data, product, size, next, "Admin", NOW);
  const fresh = tables.sizeTableRows(added.data, product, size).find((row) => row.key === added.key);
  assert.ok(fresh, "the new row exists");

  const priced = tables.saveSizeRowPrices(added.data, product, fresh, { priceKs: 27_500, priceUsd: 13.1, stock: null }, "Admin", NOW);
  const rows = tables.sizeTableRows(priced, product, size);
  assert.equal(rows.length, 2, "still two rows in the size");
  assert.equal(rows.find((row) => row.key === added.key).priceKs, 27_500, "the new row took the price");
  assert.equal(rows.find((row) => row.key === added.key).priceUsd, 13.1);
  assert.equal(rows.find((row) => row.key === base.key).priceKs, base.priceKs, "the base row kept its own price");
  assert.equal(priced.priceHistory.at(-1).newPriceKs, 27_500, "the save is in the history");

  const deleted = tables.deleteSizeRow(priced, product, rows.find((row) => row.key === added.key));
  const left = tables.sizeTableRows(deleted, product, size);
  assert.equal(left.length, 1, "deleting one row leaves the other");
  assert.equal(left[0].key, base.key);
});

test("the screen is a line, then a product icon, then that product's tables", () => {
  const source = read("apps/web/src/components/admin/AdminOptionsPricing.tsx");
  // The brand row is built from the owner's two lines, not a hard-coded pair of buttons.
  assert.match(source, /ADMIN_BRANDS\.map\(/, "the brand tabs come from the brand list");
  assert.match(source, /data-options-brand=\{entry\.id\}/);
  // The product list is an icon strip like the shop's category row, one circle per product.
  assert.match(source, /data-options-product className="flex flex-wrap gap-1\.5"/);
  assert.match(source, /PRODUCT_ICONS\[productArtKind\(entry\.category, entry\.name\)\]/, "each icon follows the product's own kind");
  assert.match(source, /rounded-full \$\{selected \? "bg-\[#4cae22\] text-white"/, "the chosen icon is the filled circle");
  // Tables sit under the icons, and the attribute editor is a detail below the prices.
  assert.ok(source.indexOf("data-options-product ") < source.indexOf("data-price-size-table"), "the strip is above the tables");
  assert.ok(source.indexOf('title="What this product sells"') > source.indexOf("data-price-size-table"), "the tables come first");
  // A line with no product says so instead of borrowing another line's tables.
  assert.match(source, /data-options-empty/);
  assert.match(source, /if \(ofBrand\.length === 0\) return undefined;/);
});

test("a row's spec can be edited, and the edit refuses what the chain forbids", () => {
  const data = store();
  const product = tee(data);
  const [row] = tables.sizeTableRows(data, product, "S");
  const edited = tables.updateSizeRowOption(data, product, row, "gsm", "240 GSM", "Admin", NOW);
  assert.ok(edited.key, edited.issue);
  assert.notEqual(edited.key, row.key, "the row is re-keyed by its new spec");
  const after = tables.sizeTableRows(edited.data, product, "S").find((entry) => entry.key === edited.key);
  assert.equal(after.options.gsm, "240 GSM");
  assert.equal(after.priceKs, row.priceKs, "the price travels with the row");
  assert.equal(edited.data.priceHistory.length, data.priceHistory.length + 1, "the edit is in the price history");

  // Sublimation only comes with Polyester, so a row already set to cotton cannot take it.
  const cotton = tables.updateSizeRowOption(edited.data, product, after, "material", "Combed Cotton", "Admin", NOW);
  assert.ok(cotton.key, cotton.issue);
  const cottonRow = tables.sizeTableRows(cotton.data, product, "S").find((entry) => entry.key === cotton.key);
  const refused = tables.updateSizeRowOption(cotton.data, product, cottonRow, "print", "Sublimation", "Admin", NOW);
  assert.ok(refused.issue, "the chain refuses Sublimation on a cotton row");
  assert.equal(refused.data, cotton.data, "a refused edit writes nothing");

  const unknown = tables.updateSizeRowOption(cotton.data, product, cottonRow, "gsm", "999 GSM", "Admin", NOW);
  assert.match(unknown.issue, /not one of the GSM values/);
});

test("two rows cannot be edited into the same combination", () => {
  const data = store();
  const product = tee(data);
  const size = "S";
  const added = tables.addSizeRow(data, product, size, { gsm: "240 GSM" }, "Admin", NOW);
  assert.ok(added.key, added.issue);
  const addedRow = tables.sizeTableRows(added.data, product, size).find((row) => row.key === added.key);
  // Clearing the only spec the second row has would leave two identical rows.
  const clash = tables.updateSizeRowOption(added.data, product, addedRow, "gsm", "", "Admin", NOW);
  assert.match(clash.issue, /already has a row/);
  assert.equal(clash.data, added.data, "a collision writes nothing");
});

test("the screen lets the owner add, edit and delete a row in place", () => {
  const source = read("apps/web/src/components/admin/AdminOptionsPricing.tsx");
  assert.match(source, /<select[\s\S]{0,400}data-options-row-option=/, "each spec cell is a select");
  assert.match(source, /changeRowOption\(row, column\.key, event\.target\.value\)/);
  assert.match(source, /updateSizeRowOption\(data, product, row, key, value/);
  assert.match(source, /data-price-size-add=\{table\.size\}/, "Add row");
  assert.match(source, /data-price-row-delete=\{row\.key\}/, "Delete row");
});
