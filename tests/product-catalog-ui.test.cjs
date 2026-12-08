const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");

const read = (relativePath) => readFileSync(path.join(__dirname, "..", relativePath), "utf8");
const root = path.join(__dirname, "..");
const client = read("apps/web/src/lib/catalog-client.ts");
const typesScreen = read("apps/web/src/components/admin/AdminProductTypes.tsx");
const libraryScreen = read("apps/web/src/components/admin/AdminAttributeLibrary.tsx");
const configScreen = read("apps/web/src/components/admin/AdminProductConfig.tsx");
const configRoute = read("apps/web/src/app/api/admin/product-config/route.ts");
const nav = read("apps/web/src/lib/admin-nav.ts");
const demoData = read("apps/web/src/lib/admin-demo-data.ts");
const shell = read("apps/web/src/components/admin/AdminShell.tsx");
const products = read("apps/web/src/lib/products.ts");
const routes = JSON.parse(read("apps/web/public/manus-routes.json"));

test("both engine screens exist and are registered", () => {
  assert.ok(existsSync(path.join(root, "apps/web/src/app/admin/product-types/page.tsx")));
  assert.ok(existsSync(path.join(root, "apps/web/src/app/admin/attribute-library/page.tsx")));
  assert.match(nav, /id: "product-types", label: "Product Types", href: "\/admin\/product-types"/);
  assert.match(nav, /id: "attribute-library", label: "Attribute Library", href: "\/admin\/attribute-library"/);
  const paths = routes.routes.map((entry) => entry.path);
  assert.ok(paths.includes("/admin/product-types"));
  assert.ok(paths.includes("/admin/attribute-library"));
});

test("every nav id has a module row and an icon", () => {
  const navIds = [...nav.matchAll(/id: "([a-z-]+)"/g)].map((match) => match[1]);
  const moduleIds = [...demoData.matchAll(/\{ id: "([a-z-]+)", label: "[^"]+" \}/g)].map((match) => match[1]);
  for (const id of ["product-types", "attribute-library"]) {
    assert.ok(navIds.includes(id), `${id} is in ADMIN_NAV`);
    assert.ok(moduleIds.includes(id), `${id} is in ADMIN_MODULES`);
    assert.match(shell, new RegExp(`"${id}": [A-Za-z0-9]+`), `${id} has an icon`);
  }
});

test("the screens talk to the catalogue API, never to the demo store", () => {
  for (const [name, source] of [["product types", typesScreen], ["attribute library", libraryScreen]]) {
    assert.match(source, /@\/lib\/catalog-client/, `${name} uses the API client`);
    assert.doesNotMatch(source, /useAdminDemoData|updateAdminData/, `${name} does not write the browser store`);
    assert.match(source, /AdminShell/, `${name} renders inside the admin shell`);
  }
  assert.match(typesScreen, /data-product-type-row/, "the type rows are addressable");
  assert.match(typesScreen, /data-product-type-capability=/, "capabilities are toggles");
  assert.match(libraryScreen, /data-attribute-value=/, "values are addressable");
  assert.match(libraryScreen, /attribute_usage|loadAttributeUsage/, "the archive shows what it touches");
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

test("the configuration screen assigns attributes and saves compatibility rules", () => {
  assert.ok(existsSync(path.join(root, "apps/web/src/app/admin/product-config/page.tsx")));
  assert.ok(routes.routes.some((entry) => entry.path === "/admin/product-config"), "the route is in the manifest");
  assert.match(configScreen, /loadProductConfig|loadAdminProducts/, "it reads the database product list");
  assert.match(configScreen, /saveAssignments/, "the assignment is saved through the API");
  assert.match(configScreen, /saveRule/, "the rule is saved through the API");
  assert.doesNotMatch(configScreen, /useAdminDemoData/, "it never reads the browser demo store");
  for (const marker of ["data-config-attribute=", "data-config-mode=", "data-config-save", "data-config-rule-save", "data-config-value=", "data-config-generate", "data-config-publish", "data-config-variant="]) {
    assert.ok(configScreen.includes(marker), `${marker} is addressable`);
  }
  assert.match(configScreen, /mode === "restrict"|"restrict"/, "the rule mode is explained");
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
  assert.match(configScreen, /generateVariants/, "the screen generates variants");
  assert.match(configScreen, /publishConfiguration/, "the screen publishes the configuration");
  assert.match(configRoute, /action === "generate"/, "the route branches on the action");
  assert.match(configRoute, /publishProductConfiguration/, "publishing goes through the repository wrapper");
  assert.match(read("apps/web/src/lib/product-catalog.ts"), /rpc\("publish_product_configuration"/, "which calls the database function");
  assert.match(configRoute, /productConfiguration/, "the variant list comes from the engine snapshot");
});
