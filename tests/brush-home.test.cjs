const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadModule } = require("./helpers/load-ts-module.cjs");
const adminData = loadModule("apps/web/src/lib/admin-demo-data.ts");
const editor = loadModule("apps/web/src/lib/editor-layers.ts");
const root = path.join(__dirname, "..");
const read = (file) => readFileSync(path.join(root, file), "utf8");

test("the Brush module shows the editor's presets, it does not keep its own", () => {
  // Owner, 2026-12-08: Fonts, Brush and Pattern are admin sections. The shelf is still the editor's:
  // the screen reads EDITOR_BRUSH_PRESETS, so a preset changed there shows up here with no second copy.
  assert.ok(adminData.ADMIN_MODULES.some((module) => module.id === "brushes"), "the dashboard lists Brush");
  assert.ok(existsSync(path.join(root, "apps/web/src/app/admin/brushes/page.tsx")), "and its route exists");
  const screen = read("apps/web/src/components/admin/AdminBrushes.tsx");
  assert.match(screen, /import \{ EDITOR_BRUSH_PRESETS \} from "@\/lib\/editor-layers"/);
  assert.match(screen, /EDITOR_BRUSH_PRESETS\.map/);
  assert.doesNotMatch(screen, /size:\s*\d+/, "the screen must not hard-code a brush size");
});

test("the editor owns the brush shelf", () => {
  const presets = editor.EDITOR_BRUSH_PRESETS;
  assert.ok(presets.length >= 4);
  assert.ok(presets.some((preset) => preset.settings.shape === "square"), "a square tip is offered");
  assert.ok(presets.some((preset) => preset.settings.shape === "round"), "and a round one");
  assert.ok(presets.every((preset) => preset.settings.size >= 1 && preset.settings.size <= 400));
  const panel = read("apps/web/src/components/EditorAdjustmentsPanel.tsx");
  assert.match(panel, /aria-label=\{`\$\{label\} presets`\}/);
  assert.match(panel, /ariaLabel=\{`\$\{label\} shape`\}/);
  assert.match(panel, /<BrushOptions/);
});
