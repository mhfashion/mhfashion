const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const shelf = loadModule("apps/web/src/lib/glb-models.ts");
const root = path.join(__dirname, "..", "apps/web");
const read = (file) => readFileSync(path.join(root, file), "utf8");

test("the GLB shelf is one folder per product", () => {
  assert.equal(shelf.GLB_MODEL_ROOT, "/glb");
  assert.equal(shelf.glbModelPath("bag"), "/glb/bag/model.glb");
  assert.equal(shelf.isSafeModelSlug("phone-cover"), true);
  assert.equal(shelf.isSafeModelSlug("Phone Cover"), false);
  assert.equal(shelf.isSafeModelSlug("../etc"), false);
});

test("the manifest is the shop's list and survives a bad row", () => {
  const { manifest, issues } = shelf.parseGlbModelManifest({
    version: 1,
    models: [
      { slug: "t-shirt", product: "T-Shirt", name: "Tee", url: "/glb/t-shirt/model.glb" },
      { slug: "Bag Cover", product: "Bag", url: "/glb/bag/model.glb" },
      { slug: "t-shirt", product: "T-Shirt", url: "/glb/t-shirt/model.glb" },
      { slug: "phone-cover", product: "Phone", url: "ftp://nope" },
    ],
  });
  assert.deepEqual(manifest.models.map((model) => model.slug), ["t-shirt"]);
  assert.equal(issues.length, 3, "a bad slug, a repeat and a bad url are each reported");
  const empty = shelf.parseGlbModelManifest(null);
  assert.deepEqual(empty.manifest.models, []);
  assert.equal(empty.issues.length, 1);
});

test("a product with no model keeps the SVG-extruded surface", () => {
  assert.equal(shelf.glbModelFor("T-Shirt").url, "/glb/t-shirt/model.glb");
  assert.equal(shelf.glbModelFor("Phone"), null, "the phone cover has no GLB yet");
});

test("the shipped manifest names files that exist and are real GLBs", () => {
  const { manifest, issues } = shelf.parseGlbModelManifest(JSON.parse(read("public/glb/manifest.json")));
  assert.deepEqual(issues, []);
  assert.ok(manifest.models.length >= 1);
  for (const model of manifest.models) {
    const file = path.join(root, "public", model.url.replace(/^\//, ""));
    assert.ok(existsSync(file), `${model.url} exists`);
    assert.ok(shelf.isGlbBytes(readFileSync(file).subarray(0, 4)), `${model.url} starts with glTF`);
  }
  for (const entry of Object.values(shelf.GLB_MODELS)) {
    assert.ok(manifest.models.some((model) => model.slug === entry.slug), `${entry.slug} is in the manifest`);
  }
});

test("the editor reads the shelf instead of hard-coding a model path", () => {
  const preview = read("src/components/EditorMockupPreview.tsx");
  assert.match(preview, /glbModelFor\(definition\.product\)/, "a shelf row dresses its product");
  assert.match(preview, /EDITOR_TSHIRT_MODEL_FALLBACK = glbModelPath\("t-shirt"\)/);
  assert.doesNotMatch(preview, /\/editor\/mockups\/3d\//, "the old 3d folder is gone");
  assert.equal(existsSync(path.join(root, "public/editor/mockups/3d")), false);
});
