const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const SRC = path.join(__dirname, "..", "apps/web/src");
const read = (relative) => fs.readFileSync(path.join(SRC, relative), "utf8");

test("the studio backdrop is a token, so both themes paint their own", () => {
  const css = read("app/globals.css");
  const root = css.slice(css.indexOf(":root {"), css.indexOf(".dark {"));
  const dark = css.slice(css.indexOf(".dark {"), css.indexOf("body {"));
  assert.match(root, /--card-art-backdrop:/, "the light theme declares the backdrop");
  assert.match(dark, /--card-art-backdrop:/, "the dark theme declares its own");
  assert.ok(!/#ffffff/.test(dark.split("--card-art-backdrop:")[1].split(";")[0]), "the dark backdrop is not white");
  const artwork = read("components/ProductArtwork.tsx");
  assert.match(artwork, /background: "var\(--card-art-backdrop\)"/, "the flat card drawing reads the token");
});

test("the card snapshot bakes the theme's backdrop and is cached per theme", () => {
  const card = read("components/ProductCard3D.tsx");
  assert.match(card, /const \{ theme \} = useTheme\(\)/);
  assert.match(card, /const CARD_BACKDROP = \{ light: "#f7f8fa", dark: "#1a1a1a" \}/);
  assert.match(card, /\|\$\{theme\}`/, "the cache key carries the theme");
  assert.match(card, /backdrop=\{backdrop\}/, "the renderer is told the colour");
  assert.match(card, /style=\{\{ background: backdrop \}\}/);
});

test("the product page stage and its media box follow the theme", () => {
  const preview = read("components/ProductMockupPreview.tsx");
  assert.match(preview, /const stageBackdrop = theme === "dark" \? "#1a1a1a" : "#f7f8fa"/);
  assert.equal((preview.match(/backdrop=\{stageBackdrop\}/g) ?? []).length, 2, "both the card and the lightbox viewer");
  assert.match(preview, /\$\{src \? "bg-white dark:bg-bg" : "bg-bg"\}/);
});

test("the 3D surfaces take a backdrop instead of hard-coding the light studio", () => {
  const surface = read("components/EditorMockupPreview.tsx");
  assert.match(surface, /const DEFAULT_MOCKUP_BACKDROP = "#f7f8fa"/);
  assert.match(surface, /scene\.background = new THREE\.Color\(backdrop\)/);
  assert.match(surface, /export function Product3DMockup\([\s\S]{0,900}backdrop = DEFAULT_MOCKUP_BACKDROP/);
  assert.match(surface, /backdrop\?: string \}\) \{/, "the prop is typed");
});
