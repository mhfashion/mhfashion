const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadModule } = require("./helpers/load-ts-module.cjs");

const designs = loadModule("apps/web/src/lib/admin-designs.ts");
const route = fs.readFileSync(path.join(__dirname, "..", "apps/web/src/app/api/admin/designs/route.ts"), "utf8");

test("a design is filed under the family folder the product page reads", () => {
  assert.equal(designs.designFamilyForTypes([{ name: "Phone Cover", category: "Accessory" }]), "Phones");
  assert.equal(designs.designFamilyForTypes([{ name: "Tote Bag", category: "Accessory" }]), "Bags");
  assert.equal(designs.designFamilyForTypes([{ name: "T-Shirt", category: "T-Shirt" }]), "T-Shirts");
  assert.equal(designs.designFamilyForTypes([{ name: "Kids T-Shirt", category: "Kids T-Shirt" }]), "T-Shirts");
  assert.equal(designs.designFamilyForTypes([{ name: "Mug", category: "Cup" }]), "Cups");
  assert.equal(designs.designFamilyForTypes([]), "Designs");
});

test("the uploaded artwork comes back out of the picker's data URL", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h10v10z"/></svg>';
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  assert.equal(designs.svgTextFromDataUrl(url), svg);
  assert.equal(designs.svgTextFromDataUrl("https://example.com/a.svg"), "");
  assert.equal(designs.svgTextFromDataUrl("data:image/svg+xml;utf8,%E0%A4%A"), "");
});

test("the upload route guards before it reads, cleans the SVG and names the key", () => {
  const guard = route.indexOf("authorizeAdmin(request");
  const body = route.indexOf("await request.json()");
  assert.ok(guard > -1 && body > -1 && guard < body, "authorizeAdmin must run before the body is read");
  assert.match(route, /enforceRateLimit\(request, "admin\/designs", RATE_LIMITS\.adminWrite\)/);
  assert.match(route, /const key = `designs\/\$\{family\}\/\$\{name\}\.svg`/);
  assert.match(route, /cleanSvg\(svg\)/, "the artwork is stripped of scripts and external refs");
  assert.match(route, /buckets\.public\.putObject\(key/);
  assert.match(route, /contentType: "image\/svg\+xml"/);
  assert.match(route, /r2_not_configured/, "a deployment without the binding says so");
  assert.match(route, /isSafeR2Segment\(family\)/, "a folder name cannot leave designs/");
  assert.match(route, /isSafeR2Segment\(name\)/);
  assert.match(route, /<svg\[\\s>\]/, "a file that is not an SVG is refused");
});

test("the admin screen saves into R2 first and says what happened", () => {
  const screen = fs.readFileSync(path.join(__dirname, "..", "apps/web/src/components/admin/AdminDesigns.tsx"), "utf8");
  assert.match(screen, /fetch\("\/api\/admin\/designs"/);
  assert.match(screen, /designFamilyForTypes\(chosen\)/);
  assert.match(screen, /svgTextFromDataUrl\(draft\.svg\.url\)/);
  assert.match(screen, /Saved to R2: /);
  assert.match(screen, /data-designs-notice/);
  // A deployment without the bucket keeps the data URL instead of losing the design.
  assert.match(screen, /r2_not_configured/);
});
