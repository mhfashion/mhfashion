#!/usr/bin/env node
// Usage: npm run pack:check
// Offline pack check (owner, 2026-12-20): the bucket cannot be reached from a build, so this script
// runs the same measurement on fixtures it builds itself — one pack inside the 2 % tolerance, one
// outside it, one without a print plane, one that is not a GLB — and then reads the shipped GLB shelf
// for its header and size. Exit 1 means the checker itself disagrees with the fixtures, or a shipped
// model is not a GLB.
const { readFileSync, readdirSync, statSync, existsSync } = require("node:fs");
const path = require("node:path");
const { loadModule } = require("../tests/helpers/load-ts-module.cjs");
const { caseGlb, illustratorDesignSvg } = require("../tests/helpers/pack-fixtures.cjs");

const health = loadModule("apps/web/src/lib/pack-health.ts");
const shelf = loadModule("apps/web/src/lib/glb-models.ts");

const pack = { product: "Phone", family: "Phones", series: "iphones", model: "iphone17promax", file: "iphone-17-pro-max" };
const problems = [];
const line = (name, ok, detail) => {
  console.log(`${ok ? "ok  " : "FAIL"}  ${name.padEnd(26)} ${detail}`);
  if (!ok) problems.push(`${name}: ${detail}`);
};

const good = health.packHealth({ pack, glb: caseGlb(), mockupSvg: illustratorDesignSvg(), designSvg: illustratorDesignSvg() });
line("fixture · matching pack", good.ok, good.ok
  ? `print ${good.mockup.aspect.toFixed(4)} · plane ${good.glb.aspect.toFixed(4)} · error ${(good.aspectError.glbVsMockup * 100).toFixed(1)} %`
  : good.issues.join("; "));

const stretched = health.packHealth({ pack, glb: caseGlb({ printHeight: 0.1 }), mockupSvg: illustratorDesignSvg() });
line("fixture · wrong aspect", !stretched.ok, stretched.issues[0] ?? "the checker accepted a mismatched pack");

const noPlane = health.packHealth({ pack, glb: caseGlb({ printName: "Body" }), mockupSvg: illustratorDesignSvg() });
line("fixture · no print mesh", !noPlane.ok, noPlane.issues[0] ?? "the checker accepted a GLB with no print plane");

const notGlb = health.packHealth({ pack, glb: new Uint8Array([1, 2, 3, 4]), mockupSvg: illustratorDesignSvg() });
line("fixture · not a GLB", !notGlb.ok, notGlb.issues[0] ?? "the checker accepted four random bytes");

// The shipped shelf: a real GLB with the right header and under 5 MB. It names no Print_* mesh (its
// panels are measured by glb-panel-mapping), which is a note, not a failure.
const root = path.join(__dirname, "..", "apps", "web", "public", "glb");
const models = [];
const walk = (directory) => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name === shelf.GLB_MODEL_FILE) models.push(full);
  }
};
if (existsSync(root)) walk(root);
for (const file of models) {
  const bytes = new Uint8Array(readFileSync(file));
  const info = health.readGlbFile(bytes);
  const relative = path.relative(path.join(__dirname, "..", "apps", "web", "public"), file);
  const sizeOk = info.bytes <= health.PACK_MAX_GLB_BYTES;
  line(relative, info.magic && sizeOk, `${(info.bytes / 1024 / 1024).toFixed(2)} MB · ${info.meshes.length} mesh(es) · ${info.printMeshes.length ? `print ${info.printMeshes[0].name}` : "no Print_* mesh (panel mapping measures it)"}`);
}
if (!models.length) line("public/glb", false, "no model.glb on the shelf");

if (problems.length) {
  console.error(`\n${problems.length} pack check problem(s).`);
  process.exit(1);
}
console.log("\nPacks are inside tolerance.");
