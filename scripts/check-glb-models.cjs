#!/usr/bin/env node
// Usage: node scripts/check-glb-models.cjs
// Checks the GLB shelf before a deploy: every row in public/glb/manifest.json names a file that exists, is
// a real GLB (the four bytes `glTF`), and is not listed twice. Exit 1 means the editor would silently fall
// back to the SVG-extruded surface for a product the shop thinks has a model.
const { existsSync, readFileSync, statSync } = require("node:fs");
const path = require("node:path");
const { loadModule } = require("../tests/helpers/load-ts-module.cjs");

const shelf = loadModule("apps/web/src/lib/glb-models.ts");
const root = path.join(__dirname, "..", "apps/web", "public");
const manifestPath = path.join(root, "glb", "manifest.json");

if (!existsSync(manifestPath)) {
  console.error("public/glb/manifest.json is missing.");
  process.exit(1);
}

const { manifest, issues } = shelf.parseGlbModelManifest(JSON.parse(readFileSync(manifestPath, "utf8")));
const problems = [...issues];

for (const model of manifest.models) {
  if (!model.url.startsWith("/")) {
    console.log(`${model.slug.padEnd(16)} remote ${model.url}`);
    continue;
  }
  const file = path.join(root, model.url.replace(/^\//, ""));
  if (!existsSync(file)) {
    problems.push(`${model.slug}: ${model.url} does not exist`);
    continue;
  }
  const bytes = readFileSync(file).subarray(0, 4);
  if (!shelf.isGlbBytes(bytes)) {
    problems.push(`${model.slug}: ${model.url} is not a GLB (no glTF header)`);
    continue;
  }
  const size = statSync(file).size;
  console.log(`${model.slug.padEnd(16)} ${(size / 1024 / 1024).toFixed(2)} MB  ${model.url}`);
  if (model.fallback) {
    const fallbackFile = path.join(root, model.fallback.replace(/^\//, ""));
    if (model.fallback.startsWith("/") && !existsSync(fallbackFile)) {
      problems.push(`${model.slug}: fallback ${model.fallback} does not exist`);
    }
  }
}

for (const product of Object.keys(shelf.GLB_MODELS)) {
  const entry = shelf.GLB_MODELS[product];
  if (!manifest.models.some((model) => model.slug === entry.slug)) {
    problems.push(`${product}: the editor knows "${entry.slug}" but the manifest does not list it`);
  }
}

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}
console.log(`\n${manifest.models.length} model(s) on the shelf, all readable.`);
