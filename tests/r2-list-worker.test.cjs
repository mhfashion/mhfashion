const assert = require("node:assert/strict");
const test = require("node:test");

const { loadModule } = require("./helpers/load-ts-module.cjs");

const worker = loadModule("Worker/r2-list.ts").default;

function bucketOf(entries) {
  const objects = entries.map(([key, size, type]) => ({
    key,
    size,
    uploaded: new Date("2026-12-17T10:00:00Z"),
    etag: "e" + key.length,
    httpMetadata: { contentType: type },
    customMetadata: {},
  }));
  const writes = [];
  return {
    writes,
    async list({ prefix = "", cursor, limit = 1000 }) {
      const filtered = objects.filter((object) => object.key.startsWith(prefix));
      const start = cursor ? Number(cursor) : 0;
      const slice = filtered.slice(start, start + limit);
      const next = start + limit < filtered.length ? String(start + limit) : undefined;
      return { objects: slice, truncated: Boolean(next), cursor: next };
    },
    async put(key, body, options) {
      writes.push({ key, body, options });
    },
  };
}

async function call(path, init, env) {
  const response = await worker.fetch(new Request("https://mhfashionwk.example" + path, init), env);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
}

const ENTRIES = [
  ["GLB/Phones/iphones/iphone6/iphone-6.glb", 480000, "model/gltf-binary"],
  ["models/t-shirt.glb", 900000, "model/gltf-binary"],
  ["mockups/Phones/iphones/iphone6/iphone-6.svg", 21000, "image/svg+xml"],
  ["designs/Phones/iphone-6 Design 1.svg", 9007, "image/svg+xml"],
  ["fonts/Inter/Inter.woff2", 120000, "font/woff2"],
];

test("the listing groups GLB models, SVG mockups and Design SVG, and never builds a link", async () => {
  const bucket = bucketOf(ENTRIES);
  const { status, body } = await call("/", {}, { R2: bucket });
  assert.equal(status, 200);
  assert.equal(body.groups.glb.count, 2, "GLB/ and models/ are the model group");
  assert.equal(body.groups.mockups.count, 1);
  assert.equal(body.groups.designs.count, 1);
  assert.equal(body.groups.other.count, 1, "a stray file is still listed");
  // The owner's rule: a bucket file is JSON, never a clickable link.
  assert.ok(!JSON.stringify(body).includes("http"), "no URL may appear in the answer");
  for (const file of body.groups.glb.files) {
    assert.equal(file.url, undefined);
    assert.match(file.key, /\.glb$/);
    assert.ok(file.sizeHuman.length > 0);
  }
});

test("one group, one prefix, a tree, and the keys alone", async () => {
  const bucket = bucketOf(ENTRIES);
  const group = await call("/?group=designs", {}, { R2: bucket });
  assert.deepEqual(group.body.files.map((file) => file.key), ["designs/Phones/iphone-6 Design 1.svg"]);
  assert.equal(group.body.label, "Design SVG");

  const prefix = await call("/?prefix=mockups/", {}, { R2: bucket });
  assert.equal(prefix.body.count, 1);

  const tree = await call("/?tree=1", {}, { R2: bucket });
  assert.ok(tree.body.tree.folders.some((folder) => folder.name === "designs"));

  const keys = await call("/?keys=1", {}, { R2: bucket });
  assert.equal(keys.body.keys.length, ENTRIES.length);
  assert.equal(typeof keys.body.keys[0], "string");
});

test("a big bucket is read page by page", async () => {
  const bucket = bucketOf(ENTRIES);
  // A two-key page proves the cursor loop: forgetting it would answer 2 of 5.
  const small = {
    async list({ prefix = "", cursor, limit = 2 }) {
      return bucket.list({ prefix, cursor, limit: Math.min(limit, 2) });
    },
  };
  const { body } = await call("/", {}, { R2: small });
  assert.equal(body.count, ENTRIES.length);
});

test("the worker refuses what it cannot serve, and says why", async () => {
  const noBucket = await call("/", {}, {});
  assert.equal(noBucket.status, 500);
  assert.equal(noBucket.body.error, "no_bucket");
  assert.match(noBucket.body.hint, /Bindings/);

  const post = await call("/", { method: "POST" }, { R2: bucketOf(ENTRIES) });
  assert.equal(post.status, 405);

  const preflight = await call("/", { method: "OPTIONS" }, { R2: bucketOf(ENTRIES) });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
});

test("saving the manifest needs the secret", async () => {
  const bucket = bucketOf(ENTRIES);
  const refused = await call("/?save=manifest.json", {}, { R2: bucket });
  assert.equal(refused.status, 403);
  assert.equal(bucket.writes.length, 0, "a refused save writes nothing");

  const saved = await call("/?save=manifest.json", { headers: { "x-manifest-token": "t" } }, { R2: bucket, MANIFEST_TOKEN: "t" });
  assert.equal(saved.status, 200);
  assert.equal(bucket.writes.length, 1);
  assert.equal(bucket.writes[0].key, "manifest.json");
  assert.equal(JSON.parse(bucket.writes[0].body).count, ENTRIES.length);
});
