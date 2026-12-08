const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const {
  GARMENT_LIGHT,
  garmentPalette,
  garmentZones,
  parseHexColor,
  seededNoise,
  zoneStrokes,
} = loadModule("apps/web/src/lib/garment-appearance.ts");

const bounds = { x: 100, y: 200, width: 1000, height: 1400 };

function luminance(hex) {
  const rgb = parseHexColor(hex);
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
}

test("the palette shades from deep to highlight around the garment colour", () => {
  for (const colour of ["#ED1E24", "#101214", "#F5F6F7", "#236B42", "#2563EB"]) {
    const palette = garmentPalette(colour);
    const values = [palette.deep, palette.shadow, palette.base, palette.highlight, palette.rim].map(luminance);
    for (let index = 1; index < values.length; index += 1) {
      assert.ok(values[index] >= values[index - 1] - 0.001, `${colour}: ${values[index - 1]} -> ${values[index]}`);
    }
    assert.match(palette.base, /^#[0-9a-f]{6}$/i);
  }
});

test("shadow passes weaken on light colours and stay strong on black", () => {
  const white = garmentPalette("#f5f6f7").shade;
  const red = garmentPalette("#ed1e24").shade;
  const black = garmentPalette("#101214").shade;
  assert.ok(white < red && red < black, `${white} < ${red} < ${black}`);
  assert.ok(white >= 0.35 && black <= 1);
});

test("an unknown colour falls back to the MH red", () => {
  assert.equal(garmentPalette("not-a-colour").base, garmentPalette("#ED1E24").base);
  assert.equal(parseHexColor("#abc").r, 0xaa);
});

test("wrinkle zones stay inside the component and are deterministic", () => {
  for (const role of ["body", "sleeve", "neck"]) {
    const zones = garmentZones(role, bounds);
    assert.ok(zones.length >= 2, role);
    for (const zone of zones) {
      assert.ok(zone.cx - zone.rx >= bounds.x - 1, `${role} ${zone.id} left`);
      assert.ok(zone.cx + zone.rx <= bounds.x + bounds.width + 1, `${role} ${zone.id} right`);
      assert.ok(zone.cy - zone.ry >= bounds.y - 1, `${role} ${zone.id} top`);
      assert.ok(zone.cy + zone.ry <= bounds.y + bounds.height + 1, `${role} ${zone.id} bottom`);
      assert.ok(zone.strength > 0 && zone.strength <= 1);
    }
    assert.deepEqual(garmentZones(role, bounds), zones);
  }
});

test("each zone paints a shadow crease and a softer highlight with finite geometry", () => {
  const [zone] = garmentZones("body", bounds);
  const strokes = zoneStrokes(zone);
  assert.equal(strokes.length, 2);
  for (const stroke of strokes) {
    assert.match(stroke.d, /^M [\d.-]+ [\d.-]+ Q [\d.-]+ [\d.-]+ [\d.-]+ [\d.-]+$/);
    assert.ok(stroke.width > 0);
    assert.ok(stroke.opacity > 0 && stroke.opacity < 0.5);
    assert.equal(Number.isFinite(stroke.width), true);
  }
  assert.ok(strokes[0].opacity > strokes[1].opacity);
});

test("the light direction is fixed so a colour change never moves it", () => {
  assert.deepEqual(GARMENT_LIGHT, { key: { x: 0.28, y: 0.16 }, fill: { x: 0.82, y: 0.7 }, rim: { x: 0.5, y: 0.02 } });
});

test("the noise helper is deterministic and inside 0..1", () => {
  for (let seed = 0; seed < 50; seed += 1) {
    const value = seededNoise(seed);
    assert.ok(value >= 0 && value < 1);
    assert.equal(seededNoise(seed), value);
  }
});

test("the renderer draws every pass from the original paths and the mockup mounts it", () => {
  const root = path.join(__dirname, "..");
  const renderer = readFileSync(path.join(root, "apps/web/src/components/GarmentRealisticLayer.tsx"), "utf8");
  assert.match(renderer, /data-garment-realistic/);
  assert.match(renderer, /data-garment-component=\{id\}/);
  assert.match(renderer, /data-garment-zone=\{zone.kind\}/);
  assert.match(renderer, /clipPath=\{`url\(#\$\{clipId\}\)`\}/);
  assert.match(renderer, /feTurbulence/);
  assert.match(renderer, /feDisplacementMap/);
  assert.match(renderer, /mode === "fill"/);

  const preview = readFileSync(path.join(root, "apps/web/src/components/EditorMockupPreview.tsx"), "utf8");
  assert.match(preview, /<GarmentRealisticLayer components=\{realisticComponents\} color=\{SVG_MOCKUP_COLOR\} mode="overlay" \/>/);
  assert.match(preview, /printAreaPath=\{printArea\.path\}/);
  assert.match(preview, /data-editor-mockup-print-shading="true"/);
  assert.match(preview, /realism=\{0\.5\}/);
  // the garment is still the SVG's own path data, not a redrawn shape
  assert.match(preview, /path: panel\.path/);
});
