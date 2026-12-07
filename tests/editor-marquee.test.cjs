const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");

test("the Move tool draws a marquee and selects every layer it touches", () => {
  assert.match(canvas, /data-editor-marquee="true"/);
  assert.match(canvas, /const \[marqueeBounds, setMarqueeBounds\]/);
  assert.match(canvas, /const marqueeRef = useRef/);
  assert.match(canvas, /function startCanvasArtworkPress/);
  assert.match(canvas, /if \(activeTool !== "move"\) return;/);
  assert.match(canvas, /marqueeRef\.current = \{/);
  assert.match(canvas, /function moveMarquee/);
  assert.match(canvas, /function endMarquee/);
  assert.match(canvas, /boundsForLayerIds\(\[layer\.id\]\)/);
  assert.match(canvas, /bounds\.x < box\.x \+ box\.width/);
  assert.match(canvas, /function selectLayersByMarquee/);
  assert.match(canvas, /setSelectedLayerIds\(next\)/);
});

test("the marquee is additive with Shift/Ctrl/Cmd and a tap clears the selection", () => {
  assert.match(canvas, /additive: event\.shiftKey \|\| event\.metaKey \|\| event\.ctrlKey/);
  assert.match(canvas, /if \(box\.width < 4 && box\.height < 4\)/);
  assert.match(canvas, /selectLayersByMarquee\(\[\], false\)/);
  assert.match(canvas, /selectLayersByMarquee\(ids, marquee\.additive\)/);
});

test("empty-canvas Move presses no longer drag the old selection", () => {
  const start = canvas.slice(canvas.indexOf("function startCanvasArtworkPress"), canvas.indexOf("function moveMarquee"));
  assert.doesNotMatch(start, /startCanvasArtworkMove\(event\)/);
  assert.match(canvas, /onPointerDown=\{activeTool === "move"[\s\S]{0,200}\? startCanvasArtworkPress/);
});

test("Ctrl/Cmd+A selects every visible unlocked layer", () => {
  assert.match(canvas, /event\.key\.toLowerCase\(\) === "a"/);
  assert.match(canvas, /layers\.filter\(\(layer\) => layer\.visible && !layer\.locked\)/);
  assert.match(canvas, /selectLayersByMarquee\(layers\.filter/);
});

test("the marquee is rendered in the artwork surface and wired to the Move handlers", () => {
  assert.match(canvas, /marqueeBounds=\{marqueeBounds\}/);
  assert.match(canvas, /onMarqueeMove=\{moveMarquee\}/);
  assert.match(canvas, /onMarqueeEnd=\{endMarquee\}/);
  assert.match(canvas, /onMarqueeMove\(event\)/);
  assert.match(canvas, /onMarqueeEnd\(event\)/);
});
