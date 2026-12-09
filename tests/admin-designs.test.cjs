// Owner, 2026-12-08: Designs sits under Orders, Options & Prices under Products, and Fonts, Brush and
// Pattern join the sidebar. The screens read the shop's own data (designs store, editor shelves, asset
// catalogues); none of them keeps a second copy.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadModule } = require("./helpers/load-ts-module.cjs");
const admin = loadModule("apps/web/src/lib/admin-demo-data.ts");
const nav = loadModule("apps/web/src/lib/admin-nav.ts");

const ROOT = path.join(__dirname, "..");
const read = (file) => readFileSync(path.join(ROOT, file), "utf8");

test("the sidebar order is Dashboard, Orders, Designs, Products, Options & Prices, ...", () => {
  const ids = nav.ADMIN_NAV.map((entry) => entry.id);
  assert.deepEqual(ids.slice(0, 5), ["dashboard", "orders", "designs", "products", "pricing"]);
  for (const id of ["fonts", "brushes", "patterns"]) assert.ok(ids.includes(id), `${id} is in the sidebar`);
  assert.deepEqual(ids, admin.ADMIN_MODULES.map((module) => module.id), "the nav and the permission list agree");
  for (const entry of nav.ADMIN_NAV) {
    assert.equal(entry.href, entry.id === "dashboard" ? "/admin" : `/admin/${entry.id}`);
  }
  const labels = Object.fromEntries(nav.ADMIN_NAV.map((entry) => [entry.id, entry.label]));
  assert.equal(labels.pricing, "Options & Prices");
  assert.equal(labels.brushes, "Brush");
  assert.equal(labels.patterns, "Pattern");
});

test("every new module has a route file", () => {
  for (const id of ["designs", "fonts", "brushes", "patterns"]) {
    const page = read(`apps/web/src/app/admin/${id}/page.tsx`);
    assert.match(page, new RegExp(`components/admin/Admin`), `${id} renders its screen`);
  }
});

test("a takedown hides the design, keeps the claim and leaves orders alone", () => {
  const data = admin.createAdminDemoData(new Date("2026-12-08T10:00:00.000Z"));
  const design = data.designs[0];
  assert.ok(design, "the seed has a design");
  const ordersBefore = JSON.stringify(data.orders);
  const after = admin.recordDesignTakedown(data, {
    designId: design.id, claimant: "Studio A", note: "Rights notice #12", admin: "Admin", at: "2026-12-08T11:00:00.000Z",
  });
  assert.equal(after.designs.find((entry) => entry.id === design.id).status, "Hidden");
  assert.equal(after.designTakedowns.length, data.designTakedowns.length + 1);
  assert.equal(after.designTakedowns[0].claimant, "Studio A");
  assert.equal(JSON.stringify(after.orders), ordersBefore, "orders are byte-identical");
  assert.equal(admin.setDesignStatus(after, design.id, "Published").designs.find((entry) => entry.id === design.id).status, "Published");
});

test("the library screens read the shop's own shelves", () => {
  const fonts = read("apps/web/src/components/admin/AdminFonts.tsx");
  assert.match(fonts, /EDITOR_SYSTEM_FONTS/);
  assert.match(fonts, /readAssetLibrary<EditorFontEntry>\("fonts"\)/);
  const brushes = read("apps/web/src/components/admin/AdminBrushes.tsx");
  assert.match(brushes, /EDITOR_BRUSH_PRESETS/);
  assert.match(brushes, /readAssetLibrary<CatalogueAsset>\("brushes"\)/);
  const patterns = read("apps/web/src/components/admin/AdminPatterns.tsx");
  assert.match(patterns, /MH_PATTERN_LIBRARY/);
  assert.match(patterns, /readAssetLibrary<CataloguePattern>\("patterns"\)/);
});

test("the designs screen cannot file a takedown without a claimant and a note", () => {
  const screen = read("apps/web/src/components/admin/AdminDesigns.tsx");
  assert.match(screen, /if \(!claimant\.trim\(\)\)/);
  assert.match(screen, /if \(!note\.trim\(\)\)/);
  assert.match(screen, /recordDesignTakedown\(current, \{/);
  assert.match(screen, /setDesignStatus\(current, design\.id, "Hidden"\)/);
});
