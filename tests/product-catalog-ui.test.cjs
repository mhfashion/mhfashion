const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");

const read = (relativePath) => readFileSync(path.join(__dirname, "..", relativePath), "utf8");
const root = path.join(__dirname, "..");
const client = read("apps/web/src/lib/catalog-client.ts");
const configRoute = read("apps/web/src/app/api/admin/product-config/route.ts");
const nav = read("apps/web/src/lib/admin-nav.ts");
const products = read("apps/web/src/lib/products.ts");

test("the engine keeps one admin screen and the old screens forward to it", () => {
  for (const gone of ["AdminProductTypes.tsx", "AdminAttributeLibrary.tsx", "AdminProductConfig.tsx"]) {
    assert.equal(existsSync(path.join(root, "apps/web/src/components/admin", gone)), false, `${gone} is gone`);
  }
  for (const route of ["product-types", "product-config", "attributes", "attribute-library", "price-table"]) {
    const page = read(`apps/web/src/app/admin/${route}/page.tsx`);
    assert.match(page, /redirect\("\/admin\/pricing"\)/, `/${route} forwards to the one screen`);
  }
  assert.match(nav, /id: "pricing", label: "Options & Prices"/, "the sidebar lists one pricing screen");
  assert.doesNotMatch(nav, /product-types|product-config|attribute-library/, "no second options entry");
});

test("the client sends the staff session and never a service key", () => {
  assert.match(client, /supabase\.auth\.getSession\(\)/, "the access token comes from the session");
  assert.match(client, /Authorization: `Bearer \$\{token\}`/, "the header is a bearer token");
  assert.doesNotMatch(client, /SERVICE_ROLE/, "no service key in the browser");
  assert.match(client, /response\.status === 401/, "a signed-out caller is told to sign in");
  assert.match(client, /cache: "no-store"/, "an admin answer is never cached");
});

test("the storefront reads the engine's option groups with a legacy fallback", () => {
  assert.match(products, /rpc\("product_option_groups", \{ p_product_id: productId \}\)/, "one engine call");
  assert.match(products, /optionGroupsFromEngine\(engine\.data/, "the rows are mapped to page groups");
  assert.match(products, /product_attribute_types/, "the legacy tables remain the fallback");
  const engineCall = products.indexOf('rpc("product_option_groups"');
  const legacyCall = products.indexOf('from("product_attribute_types")');
  assert.ok(engineCall > -1 && engineCall < legacyCall, "the engine is asked first");
});

test("the configuration route authorizes before it reads a body", () => {
  for (const method of ["GET", "PUT", "POST"]) {
    const start = configRoute.indexOf(`export async function ${method}(`);
    assert.ok(start > -1, `${method} exists`);
    const body = configRoute.slice(start, start + 1200);
    const guard = body.indexOf("authorizeAdmin");
    assert.ok(guard > -1, `${method} authorizes`);
    assert.ok(!/await request\.json\(\)/.test(body.slice(0, guard)), `${method} does not parse before the guard`);
  }
  assert.match(configRoute, /UUID\.test\(productId\)/, "the product id is validated");
  assert.match(configRoute, /RATE_LIMITS\.adminWrite/, "writes are rate limited");
});

test("variants are generated and published through the same guarded route", () => {
  assert.match(configRoute, /action === "generate"/, "the route branches on the action");
  assert.match(configRoute, /publishProductConfiguration/, "publishing goes through the repository wrapper");
  assert.match(read("apps/web/src/lib/product-catalog.ts"), /rpc\("publish_product_configuration"/, "which calls the database function");
  assert.match(configRoute, /productConfiguration/, "the variant list comes from the engine snapshot");
});
