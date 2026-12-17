const assert = require("node:assert/strict");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const design = loadModule("apps/web/src/lib/design-svg.ts");

const ILLUSTRATOR = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 24.3.0 -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
  <!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/">
]>
<svg version="1.1" xmlns:x="&ns_extend;" xmlns:i="&ns_ai;" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 189.9 391.5">
  <metadata><c2pa:manifest>AAAA</c2pa:manifest></metadata>
  <g id="Layer_1">
    <path id="print-area" d="M31.2,0 h127.6 v391.5 h-127.6 Z" fill="#ffffff" />
    <g id="guides"><path id="guide-outline" d="M0 0 H10" stroke="#ed1e24" fill="none" /></g>
  </g>
  <g id="Layer_2">
    <g><path class="st0" d="M40 40 H140 V340 H40 Z" /></g>
    <path d="M50 50 H60" />
  </g>
</svg>`;

test("the print-area layer, its guides and the metadata are dropped", () => {
  const cleaned = design.stripDesignGuides(ILLUSTRATOR);
  assert.doesNotMatch(cleaned, /id="Layer_1"/);
  assert.doesNotMatch(cleaned, /print-area/);
  assert.doesNotMatch(cleaned, /guide-outline/);
  assert.doesNotMatch(cleaned, /c2pa/);
  assert.doesNotMatch(cleaned, /<!DOCTYPE/);
  assert.doesNotMatch(cleaned, /<\?xml/);
  // An undefined entity is a fatal XML error, so an image loader would refuse the file.
  assert.doesNotMatch(cleaned, /&ns_extend;|&ns_ai;/);
  assert.doesNotMatch(cleaned, /xmlns:x=/);
  assert.match(cleaned, /xmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink"/);
  assert.match(cleaned, /id="Layer_2"/);
  assert.match(cleaned, /viewBox="0 0 189\.9 391\.5"/);
  assert.equal((cleaned.match(/<g\b/g) ?? []).length, 2, "the nested artwork groups survive");
  assert.equal((cleaned.match(/<\/g>/g) ?? []).length, 2);
});

test("a file without the print layer is left alone", () => {
  const plain = '<svg viewBox="0 0 10 10"><g id="art"><path d="M0 0 H10" /></g></svg>';
  assert.equal(design.stripDesignGuides(plain), plain);
});

test("the group remover matches the whole block, not a nested early close", () => {
  const svg = '<svg><g id="Layer_1"><g><g/></g><path d="M0 0" /></g><g id="Layer_2"><path d="M1 1" /></g></svg>';
  const out = design.removeSvgGroupById(svg, "Layer_1");
  assert.doesNotMatch(out, /Layer_1/);
  assert.match(out, /id="Layer_2"/);
});

test("the design carries an intrinsic size so an image decodes it sharply", () => {
  const sized = design.withIntrinsicSize('<svg viewBox="0 0 189.9 391.5"><path d="M0 0" /></svg>');
  assert.match(sized, /width="993" height="2048"/);
  const replaced = design.withIntrinsicSize('<svg width="10" height="20" viewBox="0 0 100 100"><path d="M0 0" /></svg>');
  assert.match(replaced, /<svg viewBox="0 0 100 100" width="2048" height="2048">/);
  const unknown = '<svg><path d="M0 0" /></svg>';
  assert.equal(design.withIntrinsicSize(unknown), unknown);
});
