# AGENTS.md

Repository memory for AI agents working on **mhfashion/mhfashion**.

## Repository layout (owner rules, 2026-11-23)
- `Plan/PLAN.md` is the **only** plan file. Part I is the project plan; Part II is the editor plan (contracts, verified
  gaps, items E1 to E23, decisions, order of work). Never create another plan, TODO or notes file; record finished
  work in `Doc/DOCUMENTATION.md`.
- `Doc/` holds documents only (index: `Doc/README.md`); `SQL/` holds numbered `NNNN_name.sql` files only, applied by
  the owner in the Supabase SQL Editor; `Worker/` holds `assets.ts` (`Plan/PLAN.md` §12.1) and `r2-list.ts`
  (the bucket listing Worker, `Doc/R2-LIST-WORKER.md`).
  `tests/repo-layout.test.cjs` fails when any of this drifts. See `Plan/PLAN.md` "Repository layout and file rules".
- `editor/` is the tracked standalone editor module (`src/`, `Plan/EDITOR_PLAN.md`, `Doc/EDITOR_DOCUMENTATION.md`) and
  is an allowed root entry in `tests/repo-layout.test.cjs`. `apps/web` must reach it only through
  `editor/src/index.ts`, never by importing its internals; the live `/create` editor still lives in
  `apps/web/src/components`, so do not confuse the two.
- The behaviour documentation of the editor is `Doc/EDITOR.md`. `Plan/PLAN.md` §6 is a short summary that points to
  Part II — do not add editor detail to §6. Old anchors (`#unified-editor-vision`, `#editor-implementation-plan`,
  `#editor-plan-from-audit`) stay in `PLAN.md` as empty placeholders so existing links resolve.

## Owner standing instructions
- **Full code-writing permission is granted for this repository** (owner, 2026-11-24): write and change code directly, without asking for approval per file or per step.
- `Plan/PLAN.md` is the single plan file and the owner refreshes it about every five hours; re-read it at the start of a turn and continue from its next item.
- Push finished work to `main` in the same turn it is validated (owner directive 5 in the plan).

## Stack
- Monorepo (`npm` workspaces). The website lives in `apps/web`; the phone app (Flutter, iOS + Android)
  lives in `App/` and shares the same Supabase project and the same Worker (see `Doc/APP.md`).
- Next.js 16 (App Router) + React 19, Fabric.js 7, Supabase, deployed as a Cloudflare Worker via OpenNext (`npm run cf:build --workspace=apps/web`).
- Node 22 (needed for the built-in `WebSocket` used by the CDP-based browser tests).

## Working agreement with the owner
- **Full code-writing permission (standing instruction from the owner).** Write the code, the tests and the documents
  directly and push when the work is done. Do not ask for approval per file or per step; ask only when a product
  decision is genuinely open, and say what you decided instead of waiting.
- The owner updates `Plan/PLAN.md` every five hours. Re-read it at the start of each turn and follow it; items that are
  still missing will be added later.

## Commands
- Build: `npm run build --workspace=apps/web`
- Type-check: `npx tsc -p apps/web/tsconfig.json --noEmit`
- Lint (run from the workspace, not the repo root): `cd apps/web && npx eslint <file>`
- Unit + spec tests: `node --test tests/*.test.cjs` — 1319 tests, 1 skipped, when a server is running
- Integration tests (`tests/guide-http.test.cjs`, `tests/search-suggest-http.test.cjs`,
  `tests/admin-api-guard.test.cjs`, `tests/security-headers.test.cjs`, `tests/editor-touch.cjs`) need a server
  first: `npm run start --workspace=apps/web -- --port 3000` then run the file. `GUIDE_TEST_ORIGIN` and
  `EDITOR_TEST_ORIGIN` default to `http://127.0.0.1:3000`; the newer HTTP tests read `MH_TEST_ORIGIN`
  (same default). CI sets both and runs the whole suite against a production build.

## Accessibility sweep (`tests/storefront-a11y-sweep.cjs`)
- Five passes: 23 storefront routes at 1440, 6 at 390, `/admin/login` signed out, **18 admin dashboard
  routes at 1440** and 6 admin routes at 390. The admin passes seed `mh-fashion-admin-demo-session-v1` in
  localStorage and wait for `[data-admin-dashboard]`; they would otherwise land on `/admin/login`. The
  login pass runs *before* the seeding, because the page redirects away when a session exists.
- Every route must have exactly one `<h1>`, named controls, unique ids, no positive tabindex and no
  heading jump larger than one level.
- An `<img>` fails only when the `alt` attribute is **missing**; `alt=""` is the correct marker for a
  decorative image. An empty alt inside a link or button with no other text still fails, because the
  control would be nameless. The admin post thumbnails are deliberately `alt=""` next to their titles.
- The phone admin pass also asserts `#admin-sidebar` is inert while closed, so the sidebar drawer cannot
  quietly become tabbable again.

## Admin sidebar (`components/admin/AdminShell.tsx`)
- On a phone the sidebar is a drawer. Closed, it is translated off-screen but still in the document, so it
  carries `inert` (only while the viewport is narrow — it is the permanent sidebar on desktop). The flag
  comes from `useMediaQuery("(max-width: 767px)")`, which reports false until hydration, so the desktop
  layout is never briefly inert.
- Opening it focuses the `<aside>`; Escape and the two close buttons call `closeSidebar`, which also
  returns the focus to the "Open navigation" button (`aria-expanded` / `aria-controls` on that button).
- The phone layout's `md:hidden` triggers mean a desktop test never sees the drawer; the sidebar section
  of `tests/admin-drawer-a11y.cjs` runs after the pricing sheet, so it is already at 390px.

## Modal focus (`lib/use-modal-focus.ts`)
- `useModalFocus(open, onClose)` is the one place that moves the focus into a `role="dialog" aria-modal`
  panel, cycles Tab inside it, handles Escape, and returns the focus to the control that opened it on
  close. It returns the ref for the panel, which must also carry `tabIndex={-1}`.
- Used by the admin `AdminDrawer`, the pricing `BottomSheet` and the product image lightbox
  (`ProductMockupPreview`). A new modal should use it too: `aria-modal` without focus management hides
  the page from a screen reader while Tab still walks it.
- The product lightbox section of `storefront-e2e.cjs` logs `SKIP` when the local catalogue is empty
  (Supabase is not configured, so `/products` has no cards and no product page exists). It asserts
  normally wherever a catalogue is present.
- The backdrop close button is `tabIndex={-1}` on purpose — it is outside the panel, so the trap never
  lands on it. Select the panel as `div[tabindex="-1"]`, not `[tabindex="-1"]`, or you get the backdrop.
- The orders table keeps a hidden copy of each row for the phone layout, so a test must pick the opener
  with `getClientRects().length`, not the first match.
- `tests/admin-drawer-a11y.cjs` seeds `mh-fashion-admin-demo-session-v1` in localStorage to skip the login
  form, opens an order with a real Enter press, tabs off the last control, and checks the Escape hand-back.
  The pricing filter sheet only exists at 390px, so that half of the test switches the viewport.

## Contact form (`ContactForm.tsx`, `lib/contact-messages.ts`)
- `contactFieldIssues(draft)` keys each rule to the field it belongs to (`name` / `email` / `message` /
  `topic` / `design`); `contactDraftIssues` is `Object.values` of it, so the sentences the admin store
  records and the form's `aria-invalid` marks come from one set of rules. Keep the two in that shape — a
  second copy of the rules is how a field ends up marked without a reason, or the other way round.
- Sending marks the offending fields `aria-invalid`, moves the focus to the first one, and lists the
  reasons in a `role="alert"` block. The success panel is `role="status"` and takes the focus; "Write
  another message" closes it and puts the focus back on the name field.
- `tests/storefront-e2e.cjs` drives the whole path with `Input.insertText` (real `input` events, which
  React's controlled fields need) and real Enter presses on the send button.

## Structural sweep (`tests/storefront-a11y-sweep.cjs`)
- Walks 23 storefront routes at 1440px and six of them at 390px, and asserts per route: exactly one `<h1>`,
  every visible control has an accessible name, every visible `img` has `alt`, no duplicate `id`, no
  positive `tabindex`, and no heading level jump larger than one.
- It skips anything under `[inert]` or `[aria-hidden="true"]` — the editor's `input[type=color]`s sit
  behind visible swatch buttons and are not unlabelled controls.
- Needs the server and Chromium like `storefront-e2e.cjs`. It found two real bugs on its first run: the
  `/mh-fashion` search input had only a placeholder, and the `/search` idle panel jumped h1 → h3.
- Add a route to `ROUTES` when a page is added; this sweep is the cheap guard that keeps the outline and
  the control names from rotting.

## The app (`App/`, Flutter)
- `cd App && flutter test` (39 tests) and `dart analyze` (clean). Flutter 3.50 moved Material out of the
  framework: import `package:material_ui/material_ui.dart`, not `package:flutter/material.dart`.
- The app reads the **same** Supabase catalogue (`products` + `product_price_ranges`, the two-query merge
  from `apps/web/src/lib/products.ts`) and the **same** `/api/delivery/quote`, so nothing is copied and a
  web change shows up in the app. Never add a local product list.
- Build-time config only: `--dart-define=SUPABASE_URL=… --dart-define=SUPABASE_ANON_KEY=… --dart-define=SITE_BASE=…`.
  Without the first two the shop tab says the catalogue is not connected instead of showing an empty shop.
- No order endpoint exists on the site yet; the app keeps the order on the phone and offers its text.
  Do not fake a `POST /api/orders` client until the route exists.
- `App` is an allowed root entry in `tests/repo-layout.test.cjs`; adding another root folder means editing
  that list.
- There is no Android SDK, JDK or Xcode in this workspace, so `flutter build apk/ipa` cannot run here.

## Testing notes
- `node --test tests/*.test.cjs` reports **1319 tests, 1318 pass, 0 fail** (one is skipped on purpose) when a server is running on port 3000. Without a server the `guide-http` and route tests fail with `ECONNREFUSED 127.0.0.1:3000` — that is environmental, not a code failure. When many files fail at once, check the port before reading it as a regression: `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/`.
- The upload section feeds a `DataTransfer` file straight into the hidden
  `input[aria-label="Upload an image to the canvas"]`: a renamed non-image must name itself in the
  notice (`compressImageUpload` catches the decode `DOMException`, which otherwise only reads "The
  source image could not be decoded."), and a real PNG must add an image layer.
- The last section types a 130-code-point Burmese word and reads the painted `tspan`s (one `<text>` per
  renderer, one `tspan` per painted line), so it fails if a line ever starts with a combining mark.
- `tests/editor-touch.cjs` is a developer tool, not part of CI (`node --test tests/*.test.cjs`), and it now runs
  **all 22 sections** to the end (`EXIT:0`, no console error): phone 390x844 and 320x740, tiny artwork, draft
  restore, 25 layers, Burmese wrapping, upload errors, landscapes, resize, theme toggle, desktop mouse/keyboard,
  hover, caret, short phone bar, Burmese effects, tablets and storage refusal. Its mockup section follows the
  single-mockup UI (`Add Mockup`, `section[aria-label="SVG mockup preview"]`, `[data-editor-mockup-live-artwork]`)
  and the 3D card's own menu item. Two traps: the tools bar stops taking tool presses after a width change, so
  the 320px pass is layout-only and the ink is proved at 390 (pick pencil with the `N` shortcut, never a tap);
  and at 320 a finger drag can be read as a pan, so `strokeCanvas` falls back to mouse events.
- Production-UI checks can be driven headlessly with Chromium + CDP:
  `chromium --headless=new --no-sandbox --remote-debugging-port=9222 about:blank`,
  then connect to `http://127.0.0.1:9222/json` over the Node 22 `WebSocket`.
  Note `Emulation.setTouchEmulationEnabled` requires `maxTouchPoints` between 1 and 16.
- Text-layer geometry: the Free Transform box comes from `editorTextCanvasBounds` in `editor-layers.ts`. It must hug the painted **glyph ink**, not the font line box: `editorTextLineMetrics` measures the ink box (`actualBoundingBoxAscent`/`Descent`) alongside the font line box, and `editorTextMetrics` unions each line's ink box around its own baseline (ignoring blank lines, including a trailing one). Using `fontBoundingBoxAscent`/`Descent` instead makes the box ~44 units taller than the capitals at the 110px default. A reported ink descent of exactly `0` is a real measurement (caps have no descender), so only fall back to the 0.2em estimate when the browser reports no font line box at all. `layerCanvasBounds` adds an 18-unit grab margin to strokes/shapes/images but **0 for a pure text layer**, so the text outline lands on the ink. Verify by comparing the `[data-transform-outline]` rect to `[data-editor-text-content]`'s `getBoundingClientRect()`; measured padding is 1-4px (outline stroke plus handle), and pixel scans of a screenshot agree.
- Transform handle hit areas: `handleHitRadiusPx = Math.min(15, Math.max(5, shortestSide * 0.3))`. A fixed 15px radius swallowed a ~24px one-line text box entirely, so dragging the text resized it instead of moving it. The rotate handle sits `rotateOffset = Math.max(58, (handleHitRadiusPx + rotateHitRadiusPx + 10) / unitScale)` below the box; a fixed 58-unit drop put its circle on top of the bottom-centre resize handle on short boxes.
- The caret pan follows `window.visualViewport`, not the layout box: a phone keyboard shrinks the visual viewport only, so clamping to `viewport.getBoundingClientRect()` leaves the caret under the keyboard (measured 490-529 against a visible bottom of 334 at 390x844). It also re-runs on `resize`, `orientationchange` and the visual viewport's `resize`/`scroll`, because the keyboard opening moves the caret without changing the text.
- Typing past the viewport edge: `keepTextCaretVisible` pans the workspace by the caret's own line (`editorTop + caretLine * lineHeight`), not by the textarea box. The textarea grows taller than the viewport after ~12 lines, so following its box made the pan oscillate and left the caret off-screen. Calls are coalesced through `caretPanFrameRef`, otherwise the value effect and the caret listeners each shift in the same frame and the pan overshoots by a full line. Verified on desktop/laptop/phone at 26 lines: the caret line stays inside the viewport.
- Re-entering an existing text layer must place the caret at the end (the overlay's `textAreaRef` effect); otherwise Enter inserts a line above the text and typing overwrites the start.
- The ambient `GITHUB_TOKEN` is read-only (`403 Resource not accessible by integration`), but the owner
  has supplied a fine-grained PAT with `Contents: write` and `main` is pushed with it. Pass it inline and
  leave `origin` on its read-only URL:
  `git push "https://x-access-token:$TOKEN@github.com/mhfashion/mhfashion.git" HEAD:main`.
  A 403 again means the PAT is missing or expired — a credential problem, not a repository problem.

## Products = product types (`/admin/products`, `lib/admin-product-types.ts`)
- **Two lines (owner, 2026-12-08): MH Fashion and Nyein.** A chip per line (`data-product-type-brand`) with its
  type count; the board shows the chosen line and **New product type** adds into it (the drawer says
  "Adding to <line>"). `AdminProductType.brand` is optional and reads as `MH Fashion` when absent, so a store
  saved before the split is unchanged. Nyein seeds **empty** — do not invent Nyein types. A type name only has
  to be unique inside its line, and a Nyein id is `type-nyein-<slug>`. A created product row carries the same
  `brand`, which is the storefront's `sub_brand` when a write path exists; `/nyein` still reads Supabase today.
- **Owner decision 2026-12-08: Products adds a type of thing, not a catalogue row.** The table and drawer with
  design name, artwork, fabric, GSM, tags, price and size chart are gone from this screen. The unit is a type —
  T-Shirt, Cup, Bag, Phone Cover — and the screen shows its work, not a form.
- **The card carries no pricing (owner, 2026-12-08).** It shows the type name, how many products it holds
  (`data-product-type-count`), the product chips and Rename / Delete. There is no "priced as" caption, no
  Priced/Needs-price badge, no price counters and no Prices button — those live in Options & Prices only.
  Markers: `data-product-type-name`, `-count`, `-product`, `-edit`, `-remove`, `-new`, `-notice`, `-refusal`,
  `-save`, `-issues`, `-name-input`, `-category`, `-note`.
- The drawer's engine-category field is labelled **Item kind** (it said "Priced as" until 2026-12-08).
- The drawer asks three things: **Name** (2–32 chars, unique, case-insensitive), **Priced as**
  (`POST_CATEGORIES`), optional **Note**. Do not add the old product fields back; sizes, options and prices
  belong to Options & Prices.
- `addProductType` creates the type **and** one product row (`product-<slug>`, status Draft, the category's size
  run, `typeId`) **and** one price row per combination the category's spec preset sells, plus the
  `productPricingAttributes` preset. Without the product row the pricing engine has nothing to price; without
  the combination rows the grid opens as a wall of Missing price.
- `productTypeIdFor` is how a product finds its card: a stored `typeId` wins, else the name (`Phone Cover`,
  `Tote Bag`) or the category. Bag and Phone Cover are both category `Accessory`, so the name check is what
  keeps them apart — do not drop it.
- Renaming a type renames its product row. Deleting a type removes its products, prices, stock and preset; the
  one refusal is an order that names one of those products, and the last type cannot go.
- The type record, `SEED_PRODUCT_TYPES` and `normalizeProductTypes` live in `lib/admin-demo-data.ts` (still
  import-free); `productTypes` is optional on the store, so a saved blob from before the change reads as the
  seed list.
- Tests: `tests/admin-product-types.test.cjs` (15, the two lines included); `tests/admin-price-table.test.cjs`,
  `tests/admin-takedown.test.cjs` and `tests/pricing-connections.test.cjs` pin the screen's contract.
- Plan: `Plan/PLAN.md` §10.4.

## Options & Prices opens on a product list (`AdminOptionsPricing.tsx`)
- The single product `<select>` is gone (owner, 2026-12-08). The screen opens on a **list** of products:
  name, `line · type`, size count, status, an Open marker on the chosen one, and a search box over name,
  category and type. Markers: `data-options-product` (the list), `data-options-product-item="<id>"` (a row,
  `aria-pressed`), `data-options-summary`.
- The rest of the screen (what the product sells, the price table, Save through `saveVariantChanges`) still
  follows the chosen product.
- **Next steps are written in `Plan/PLAN.md` §10.5**: step 3 splits the one price table into one table per
  size (`data-price-size-table`), step 4 adds the open/closed switch per table and per row
  (`data-price-size-toggle`, `data-price-row-toggle`, writing `availability`), step 5 is the verification pass.
  Do not build them piecemeal without reading that section first.

## Posts = Guide posts only (`/admin/posts`, `lib/admin-guide-posts.ts`)
- **Owner decision 2026-12-08: Posts publishes Guide articles and nothing else.** The Guide / Product /
  Nyein tabs, the per-category product board, the SVG upload and the combination price rows are gone from
  the screen. Do not bring a second post type back; a product is priced in `/admin/pricing` only.
- The screen is one list plus one drawer. Markers the tests read: `data-guide-post-new`, `-row`, `-edit`,
  `-remove`, `-status-filter`, `-notice`, `-issues`, `-save`, `-title`, `-slug`, `-category`, `-status`,
  `-featured`, `-excerpt`, `-cover`, `-seo-title`, `-seo-description`, `data-guide-section`,
  `data-guide-section-add`, `data-guide-tag-en` / `-my` / `-add`, `data-guide-product-link`.
- `lib/admin-guide-posts.ts` owns the rules: `slugifyGuideTitle`, `guideReadingMinutes` (200 words a
  minute, 1–60), `guideDraftIssues` (returns `{ field: message }`, so the drawer can mark the input),
  `guideSlugTaken` (also against the live starter articles), `guidePostFromDraft` (trims, drops empty
  sections, stamps `publishedAt` once), `upsertGuidePost` / `removeGuidePost` (new arrays, never mutate).
- The **post shape** (`AdminGuidePost`, `AdminGuideSection`) and `normalizeGuidePosts` live in
  `lib/admin-demo-data.ts`, which must stay import-free: a stored blob is repaired on read (a bad address,
  a non-string paragraph, a tag without English is dropped) instead of white-screening the screen.
- The store field is `AdminDemoData.guidePosts`; the seed is `[]`. `data.tshirtPosts` and its helpers stay
  as data because stored posts and price history reference them — nothing in the UI edits them.
- Saving is browser-local. The storefront reads `guide_posts` in Supabase, so the notice says the article
  appears at `/guide/<slug>` **once the write path is connected**. Never claim a saved post is live.
- Product links store catalogue **slugs**; the demo products have no slug column, so the drawer derives one
  from the name (`guideProductSlug`) and the storefront drops a slug the catalogue does not hold.
- Tests: `tests/admin-guide-posts.test.cjs` (rules), plus the screen contracts in
  `tests/admin-posts.test.cjs`, `tests/post-categories.test.cjs` and `tests/guide-products.test.cjs`.
- Plan: `Plan/PLAN.md` §10.2 (the screen and its next four items), §10.3 (the one price screen).

## Product preview (`components/ProductMockupPreview.tsx`)
- The product page preview is driven by the customer's selection, not a photo carousel. The old fake "1 / 4" counter and the `View 2/3/4` thumbnails were placeholders; they are gone.
- Mockups come from R2: `NEXT_PUBLIC_R2_PUBLIC_URL` is the public bucket origin and objects live at `mockups/<product-slug>/<look>.<ext>`. **This env var is inlined at build time**, so it must be set for the Cloudflare/Worker build as well, or the storefront only ever shows the catalog image.
- A *look* is colour + fit + sleeve. Size is deliberately excluded: the photo of a black oversized tee is the same for M and XL, so a bucket only needs the photos that actually differ. `mockupKeys` walks `black-oversized-short-sleeve` → `black-oversized` → `black-short-sleeve` → `black` → `default`, and `mockupCandidates` expands each key across `webp`, `png`, `jpg` before falling back to `product.imageUrl`.
- The fallback chain runs through `<img onError>` **and** a mount check for `complete && naturalWidth === 0`. Without the mount check a 404 that lands before hydration leaves the preview stuck on a broken image, because the error fires before React attaches its handler.
- The design overlay sits in `PRODUCT_PRINT_AREA` (fractions of the image box, currently 30% / 22% / 40% / 46%). Tune that constant when real mockup photos arrive; it is the only geometry the preview owns.
- Design source, highest priority first: `?design=` (URL or data URL), `product.designSvgUrl`, then the editor draft. `lib/design-draft.ts` keeps the open editor artwork in `localStorage` (`mh-fashion-design-draft-v1`), written by `EditorCanvas` on a 400 ms debounce; an empty draft paints nothing.
- Draft layers are rendered with the same `EditorArtworkLayers` as the editor, inside a `1000 x 1200` viewBox, so the preview matches the canvas without a second renderer.
- The enlarged 3D garment and compact rotation control are limited to normalized T-shirt `productType` values (`isTshirtProductType`); Lost in Space is only a compatibility fallback when the catalog type is missing. Other product types keep their photo/catalog preview until their own 3D mockup is ready.
- Center the product-view garment optically: GLB camera position and `lookAt` must use the measured garment bounding-sphere center on all axes, and size/zoom scaling must use the viewer's center origin.
- The product-page rotation control uses a compact outlined cube with orbital arrow loops (`ProductRotation3DIcon`) beside the existing range slider; do not replace it with a generic single-axis rotate glyph.
- Never use the T-shirt 3D model as a generic missing-image fallback. If a non-T-shirt has no available photo, render the neutral unavailable state instead.
- Tests: `tests/product-mockup.test.cjs`.

## Move tool on the SVG mockup (`MockupLiveArtwork`)
- The 2D mockup draws the **live design**. `EditorCanvas` builds `mockupLiveArtwork` (the printed panel, its
  artwork transform, the canvas layers and the same `canvasLayerTransforms`/`Scales`/`Origins`/`Rotations`,
  plus the selection bounds) and `MockupSvgSurface` paints it with `EditorArtworkLayers` inside
  `[data-editor-mockup-live-artwork]`. One transform source, so a canvas move shows on the mockup at once.
- The panel is the one that is printed: the first whose `mockupPrintAreaFor(...)?.side === "front"`.
- The Move tool picks on `[data-editor-mockup-artwork-surface]` (the print-area path, rendered only while
  `activeTool === "move"`). `mockupLivePointAt` maps the pointer with the SVG's own
  `getScreenCTM().inverse()` and then undoes the panel artwork transform (`(local - artwork.x) / scaleX`), so
  no offset can creep in; the **canvas** `hitTestLayerAt` picks the layer.
- The drag writes `setCanvasLayerTransforms` (clamped to `CANVAS_LAYER_TRAVEL_LIMIT`), never a mockup-only
  value. A press that hits no layer returns early, so empty space still drags the mockup card
  (`startNodeDrag("Mockup")`).
- Verified in Chromium at 1440x900: a 50 x 35 px drag on the mockup moved its artwork exactly 50 x 35 px and
  moved the canvas layer by the same 512 artwork units (149.6 px); dragging the canvas stroke 40 px moved the
  mockup by 13.35 px (the same units at the smaller scale). The card never moved.
- **Do not clip the live design**: `tests/glb-mockup.test.cjs` asserts `MockupSvgSurface` has no `clipPath`
  (a placement past the print area stays visible, and the mirror follows the same rule).
- A layer already dropped as a placement is skipped by the mirror, so the copy is never painted twice.
- Tests: `tests/editor-mockup-live-artwork.test.cjs`.

## GLB shelf (`public/glb/`, `lib/glb-models.ts`)
- **Brand → product → variant**: `apps/web/public/glb/<brand>/<product>/<variant>/model.glb`, listed in
  `public/glb/manifest.json` (owner, 2026-12-08). Brand folders are `mh-fashion` / `nyein`; product folders
  are the editor product slug (`t-shirt`, `phone-cover`, `bag`); the variant folder is what actually differs —
  a T-shirt's cutting (`crew-neck`, `v-neck`, `polo-neck`, `round-neck`), a phone cover's phone
  (`samsung/galaxy-s24`). A variant may be several slash-separated segments.
- `glbModelCandidates()` is the fallback chain: the exact variant, then its parents
  (`samsung/galaxy-s24` → `samsung`), then `<product>/default`, then the product folder itself. `glbModelFor()`
  returns the first key in `GLB_MODELS`; with no hit the product keeps its own `modelUrl`, and with neither the
  3D surface is extruded from the SVG panels — a missing model is never an empty card.
- The editor passes the header's **MH Cuttings** value down (`EditorHeaderBar2` → `onCuttingsChange` →
  `/create` page state → `EditorCanvas cutting` → `EditorMockupPreview variant`), so dropping a
  `v-neck/model.glb` folder is all a new cutting needs. Nothing else is keyed by brand yet; the shelf resolver
  takes one.
- The T-shirt's model is the **shipped** copy (`/glb/mh-fashion/t-shirt/crew-neck/model.glb`): the bucket's
  `models/t-shirt.glb` answers 404 (checked 2026-12-20), so the pack names the shipped file until that object
  is uploaded. The old `public/editor/mockups/3d/` folder is gone — do not put a model back under the 2D
  mockup tree.
- Folder segments are lowercase-dashed (`isSafeModelSegment`, `isSafeModelVariant` refuses `../etc`, `Samsung`,
  `a//b`); the file is always `model.glb`; a GLB starts with the four bytes `glTF` (`isGlbBytes`).
  `parseGlbModelManifest` drops a bad brand / variant / repeat / url and reports it instead of throwing.
- `npm run glb:check` (scripts/check-glb-models.cjs) fails on a missing file, a mislabelled file, a bad row,
  or a key the editor knows that the manifest does not list. Run it after adding a model.
- Verified 2026-12-08 with the R2 model blocked in Chromium: `/create` requested the shelf GLB (200) and the
  card read "3D Mockup · GLB garment" with the shirt rendered. `Doc/GLB-MODELS.md` is the document;
  `tests/glb-models.test.cjs` pins the rules, and `glb-mockup` / `glb-panel-mapping` read the same file.

## Editor 3D mockup (`components/EditorMockupPreview.tsx`, `lib/glb-panel-mapping.ts`, `lib/editor-mockups.ts`)
- **The 3D Mockup is the SVG Mockup's paths in three dimensions.** `lib/editor-mockups.ts` holds one `EditorMockupDefinition` per product: the SVG source, the panel paths, the artwork transforms and the panel bounds. The T-shirt definition carries the authored GLB (`modelUrl`), which already assembles its four panels. A product without a GLB — the phone cover — has no `modelUrl`, so `SvgPathGarmentSurface` extrudes the product's own `back-body` path with `SVGLoader` + `ExtrudeGeometry` and paints each placement as a textured plane on its panel's face. Do not special-case a product by name in the component; add a definition instead.
- `EditorProduct` drives both cards. `EditorCanvas` passes `product` to every `EditorMockupPreview`, and `editorMockupFor(product)` selects the panels for the SVG surface, the placement hit test and the 3D model. Product = Phone shows `public/editor/mockups/2d/phone-cover.svg` (front and back panels), never the T-shirt. A product switch filters out placements whose panel the new product does not have (the T-shirt sleeves cannot live on a phone cover).
- The phone SVG is 3000 x 3500 with `front-body` (screen) and `back-body` (printable case) paths; `PHONE_MOCKUP` copies those `d` strings and `tests/editor-mockup-products.test.cjs` asserts they match the file. The camera module is drawn in the 2D artwork and modelled as a rounded bump with three lenses and a flash in 3D. Its `fitMargin` is 0.95 so the taller case clears the in-card rotate icon; the T-shirt keeps 0.80.
- The SVG-extruded model uses the **back-body** outline as its body (one silhouette, not both side-by-side views), centres it at 1.35 units, flips SVG's downward Y, and maps a placement's `frame.center`/`width`/`height` through the same scale. `front-body` placements sit on the -Z face with the plane turned 180 degrees; `back-body` placements sit on +Z, which is what the card shows at 0 degrees.
- **Artwork fidelity is a contract.** The 3D decal/plane must show the same colour, sharpness and position as the SVG mockup. `artworkTextureDocument` rasterises at 3 px per artwork unit with a 2048 px cap (a 1000 x 1200 placement is 1707 x 2048; a tiny crop stays small). Both paths tag the texture `SRGBColorSpace` and draw it with an unlit `MeshBasicMaterial`, so the source colour is never shaded. The flat phone plane also sets `generateMipmaps = false`, `minFilter = LinearFilter` and `anisotropy = 8`; mipmaps soften downscaled text on a head-on face. The GLB decal keeps mipmaps because the shirt is curved and rotates.
- `svgPanelModelPlacement` maps a placement onto the extruded body from the **panel's own** box centre, not the model centre: a front placement is mirrored in X (a viewer at -Z sees model -X on their right) and sits at -Z, a back placement sits at +Z. The plane depth uses the **measured** geometry half-depth, not `depthSvg / 2`: the bevel adds to the z extent, and the smaller value parks the plane inside the case where it is hidden.
- Flip SVG's downward Y with `geometry.rotateX(Math.PI)`, never a negative Y scale. A negative determinant reverses the triangle winding, culls the near cap, and lets the far-side artwork show through the body (the front text appeared mirrored on the back). The product definition's `caseGradient` (the phone's `#eef1f4 -> #d5dade -> #b7bec4`) is baked into vertex colours (sRGB -> linear) and drawn with `MeshBasicMaterial({ vertexColors: true })`, so the case matches the SVG; the camera bump and lenses stay lit.
- Verified in headless Chromium with a seeded front (`FRONT`, red) and back (`BACK`, blue) placement: 0 degrees shows only the blue back artwork, 180 degrees only the red front artwork, each text centre within 0.002 of the panel size from the 2D card, width ratio within 0.03, exact `#1a73e8` / `#d93025`, and 95-108 % of the vector card's sharpness. The T-shirt GLB decal was checked the same way with green front / blue back: exact colours, no bleed-through, and the artwork on the chest and back.
- The GLB's base-colour map is a mid-grey fabric scan. It is dropped so the shirt keeps the flat `SVG_MOCKUP_COLOR` the 2D mockup paints; the normal and roughness maps stay, so the folds still shade. Multiplying the scan by the garment colour made the shirt a dark maroon, and a photo layer's transparent background picked that shade up.
- The SVG mockup the shop uploads to R2 is parsed by `lib/svg-mockup.ts`. Layers are named `front-body` / `back-body` / `left-sleeve` / `right-sleeve`; print layers are `print-area-front` / `print-area-back` (a T-shirt) or `print-area` (a jersey). A print layer may be a `<path>` or a `<g>` whose first path is the area; `translate`/`scale`/`matrix` compose, a rotation is reported. The text is fetched through `/api/image-proxy` (a public R2 object is readable as an image but not always CORS-readable as text), parsed, and merged with `mergeSvgMockupConfig`; an SVG with no print layers keeps the built-in print areas.
- A single print area is a wrap print (`continuation`): the 2D artwork is not clipped (the print area is a guide), and the 3D decal spans the garment so it continues onto the sleeves/connected paths. A T-shirt's two print areas map to their own torso sub-region. The 2D mockup draws an amber dashed `data-editor-mockup-print-area` outline; do not make it blue/green, the fidelity probes sample those colours.
- A real print layer (`source: "svg"`) is a sub-area of the panel and maps to the matching sub-region of the 3D garment; the built-in fallback (`source: "config"`) keeps the whole-panel mapping, which is the verified placement.
- A photo layer's tone/colour filter is an SVG `filter` attribute on a wrapper `<g>` around the `<image>`, not a CSS `filter` style: an SVG loaded as an image (the decal texture) ignores the CSS property but applies the attribute. The CSS-only functions (clarity, sharpen, …) stay on the `<image>`.
- For the T-shirt, the 3D card projects each SVG mockup placement onto the loaded GLB surface; it does **not** use fixed per-panel rectangles. The mapping is measured from the GLB at load, so replacing the model does not need new constants.
- `collectMeshGeometry` reads every mesh into the model root's space (positions, normals, indices). `modelOrientationYaw` finds the neckline dip, and `canonicalizeModel` turns the model so the arms run along X and the front faces +Z, scales it to 1.35 and centres it. The component applies `model.rotation.y = canonical.yaw`; do not rotate the mesh instead or the regions no longer match the decal frame.
- `buildGlbPanelRegions` classifies each triangle by its centroid x (torso vs sleeve) and averaged normal z (front > 0.25, back < -0.25), then measures 1 %/99 % bounds. `torsoTop` is the **sleeve cap's** top, not the collar top: using the collar made chest artwork drift upward.
- `projectSvgPlacementToGlb(frame, panelBounds, region, depth)` maps the frame's `u`/`v` onto the region and returns the decal basis. The back panel mirrors X (`basis.x.x = -1`), because the back view's left is the garment's +X side. The frame's rotation turns the basis, so a rotated placement rotates on the shirt.
- **A sleeve is a tube.** `buildSleeveProfile` samples its centre and radius along the arm from the sleeve mesh vertices, and the sleeve branch maps `v` to the angle around the arm (`v = 0` at the sleeve cap, `v = 1` at the underarm) instead of world Y. A plain world-Y projection puts the artwork above the sloped cap and the ±Z ray misses the mesh, so the decal silently disappears. The branch returns `surface` + `normalVector` and a cylindrical basis; the torso keeps the planar mapping.
- **Sleeve left/right:** the SVG's left sleeve patch is the viewer's left sleeve at 0°, i.e. the garment's **-X** mesh side; the right patch is +X. Pair the left patch with the right mesh bounds/profile (and vice versa). Pairing the left patch with +X lands it on the wrong arm and the +X sleeve's left-handed u/v basis mirrors the artwork. `tests/glb-panel-mapping.test.cjs` pins the swapped `horizontal.from/to`.
- The torso ray is cast along ±Z from outside the model to the first mesh. For a sleeve the renderer snaps `projection.surface` onto the mesh along `normalVector` (origin = surface + normal × depth, direction = −normal) and builds the decal from that hit; the computed surface point is the fallback. A placement at the very top/outer sleeve edge can wrap over the cap and read as mirrored — that is the artwork crossing the seam, not the mapping.
- `artworkTextureDocument(artworkSvg, bounds)` crops the texture to the placement box; the decal box carries the same box. Without the crop the artwork shrinks inside the full 1000 × 1200 canvas.
- The decal group is a child of `garment` and is built with `garment.rotation.y = 0`, then the saved rotation is restored, or a later placement update bakes the user's rotation into the decal.
- The editor opens the 3D card at **0°** (front); the product page keeps 18°. The card has no bottom "Rotate" slider: a small in-card icon (`data-editor-mockup-rotate-icon`) drags the garment left/right (yaw), the hidden rotation range keeps keyboard control, and the front/back placements follow. `GLBGarmentSurface` applies `rotation.y` with Euler order `YXZ`, zeroing and restoring it while decals are rebuilt. There is no up/down tilt: it was removed on the owner's request (2026-12-07).
- The editor's 3D card wears the **live canvas design**, not only the dropped copies: `EditorCanvas`
  serializes its export renderer (`serializeArtworkSvg(exportSvgRef.current)`, 120 ms debounce) into
  `liveArtworkSvg`, and `ThreeDPreview` turns it into one `front-body` placement ahead of the placements
  list. Memoize that list (`shirtPlacements`) — a fresh array reloads every decal texture on a rotate drag.
- The editor card fits the garment with `EDITOR_FIT_MARGIN` **0.80** — the camera sits 20% closer than the exact bounding-sphere fit, so the shirt fills more of the frame. The product page keeps the 1.2 default and **does not** add a zoom scale (`scaleMultiplier={1}`): the old 1.32× scale cropped the garment at the media box's edges, which the owner rejected. The sphere is rotation-invariant, and the shirt's own silhouette stays inside the frame at every yaw and size (`PRODUCT_SIZE_SCALE` tops out at 1.09, inside the 1.2 fit margin).
- **The 3D card reads the parsed mockup file, and prints on the panel it declares.** `Product3DMockup` wraps
  `editorMockupFor(...)` in `useEditorMockupConfig`, so `panels` / `printAreas` come from the SVG the same way the 2D
  card reads them; the built-in definition only knows the T-shirt's front/back. `liveMockupPanel` returns the first
  panel that **has** a print area (front preferred), so a phone case — whose only print area is on `back-body` — no
  longer answers `front-body`, which has no print plane and left the case blank.
- **The product page models a phone cover too.** `ProductMockupPreview` asks `editorProductForProduct(productType, name)`
  which shape the product is (phone/cover/case → `Phone`, else `T-Shirt`) and opens the 3D view when that product has
  an R2 pack (`r2AssetsFor("Phone")`); a tote bag must not borrow the tee. `Product3DMockup` takes `product`/`variant`,
  reads `editorMockupFor`, the shelf model (`glbModelFor`), the print panel (`liveMockupPanel` — the phone prints on
  its `back-body`), `config.modelColor` and `config.printAreas`, so no T-shirt constant reaches a case. Without this the
  shop's phone products showed "Product image unavailable".
- **A print-area mockup cuts the artwork to the product's own shape.** `printAreaAlphaDocument` builds the print area's
  path (white on black) and `GLBGarmentSurface` uses it as the plane's `alphaMap`, so a case's rounded corners and
  camera hole are not painted over with a rectangle. The T-shirt is never clipped (its 2D card does not clip either).
- **The print-area guide is a hairline, and it is not drawn on a print-area mockup.** It was `strokeWidth="8"` in the
  SVG's own units — a 12 % band across the phone's 67-unit viewBox, painted over the artwork. The width now scales
  with the viewBox (`view.width * 0.006`), and `config.hideSourceImage` (a print-area file: the whole surface prints)
  skips the outline entirely.
- The product page's compact viewer uses the same in-card rotate icon (`data-product-3d-rotation-icon`, the 3D cube glyph) instead of its old icon+slider bar; it turns left/right only. The enlarged lightbox passes `showControls={false}` with no rotation control, so it shows the garment and the close button only — the owner removed its rotation/zoom bar (2026-12-08); `tests/product-mockup.test.cjs` fails if either comes back.
- A rotation or zoom render must not rebuild the WebGL scene. `GLBGarmentSurface` and `SvgPathGarmentSurface` read `onError` through a ref, so it is not a build dependency, and `Product3DMockup` memoizes its placements and its error callback. A fresh callback/array on every render tore the scene down and reloaded every texture — the owner saw the print appear and disappear (2026-12-07).
- The GLB's embedded textures decode from same-origin blob URLs, so `proxy.ts` `connect-src` includes `blob:`. Without it the shirt renders untextured and the console logs `THREE.GLTFLoader: Couldn't load texture`.
- Tests: `tests/glb-panel-mapping.test.cjs` parses the GLB and checks the canonical size, the four region bounds (including the swapped sleeve sides and the tube profile), the sleeve surface/basis, corner order, back mirror, size/rotation and the texture crop. `tests/glb-mockup.test.cjs` pins the component wiring; `tests/editor-mockup-products.test.cjs` pins the product definitions, the phone SVG paths, the product switch, the front/back placement mapping and the texture resolution. If the GLB changes, re-measure the expected values; the runtime recomputes them.
- A texture is an SVG loaded as an image, and the browser refuses external resources inside one. A photo referenced by URL (the Photos library's Lorem Picsum placeholders, or a licensed R2 photo) therefore painted as the broken-image glyph on the decal while the 2D mockup showed it. `inlineArtworkImages` fetches each external `<image href>` through `/api/image-proxy` and embeds the bytes as a data URL before `artworkTextureDocument` crops it; a photo the proxy cannot fetch keeps its URL. The proxy is allow-listed (picsum, fastly.picsum, public R2 `*.r2.dev`, and the `NEXT_PUBLIC_R2_PUBLIC_URL` host), 8 MB / 10 s / 120 a minute, and never fetches an arbitrary host.

## Admin orders (`components/admin/AdminOrders.tsx`)
- Every order is listed; the screen adds a **Today** card, date presets (`Today` / `Last 7 days` / `Last 30 days` / `All`), a hand-typed `From`/`To` range, a sort select, and an "Orders by day" strip where clicking a day narrows the range to that day.
- Stage chips, the CSV export and the summary line all read the **date-filtered** list (`inRange`), not `data.orders`, so the counts always match the rows on screen.
- Orders are filed by the admin's **local** day (`adminDayKey`), not the UTC day. `revenueByDay` used `toISOString().slice(0,10)`, which in UTC+6:30 keyed each local-midnight bucket to the previous day, so the dashboard chart showed every order one day late. Both sides now use `adminDayKey`.
- `adminTodayKey()` wraps `Date.now()` so the screen can read "today" without calling an impure function during render (the `react-hooks/purity` lint rule rejects `Date.now()` in a component body).
- A range bound may be empty: `""` means open-ended, so `{ from: "2026-11-01", to: "" }` means "from that day on".
- Tests: `tests/admin-orders.test.cjs`.

## Apparel attribute chain (`apps/web/src/lib/editor-attributes.ts`)
- One module owns the §4.1 chain: `PRINT_METHOD_OPTIONS` (DTF, Sublimation), `FABRIC_TYPE_OPTIONS` (Combed Cotton, Compact Combed Cotton, Polyester), `KNIT_STRUCTURE_OPTIONS` (Single Jersey, Interlock, Air Layer), `MH_CUTTINGS_OPTIONS` (Crew Neck, V-Neck, Polo Neck, Round Neck).
- `fabricTypeOptions(printMethod)` collapses to Polyester under Sublimation; `knitStructureOptions(fabricType)` gives Interlock/Air Layer for Polyester and Single Jersey/Interlock for cotton. `narrowEditorAttributes` re-applies both after any change, so a value the cascade drops falls back to the first option still offered instead of staying on screen.
- The Posts module uses the same names: `TSHIRT_POST_ATTRIBUTES` keys are unchanged (`material`, `knit`, `cutting`, `print`) but the labels are Fabric Type / Knit Structure / MH Cuttings / Print Method, and the option values match the chain.
- `normalizeTshirtPostOptions` maps a stored post's old words (Cotton, Premium Cotton, Blend, Standard, Raw Edge, Raglan, Screen Print) onto the chain and returns the **same object** when nothing changed — keep that identity, the store hands the post back on every read.

## Editor Header Bar 2 layout
- Eight field boxes on one 1440 row (Product, Print Method, Fabric Type, Knit Structure, MH Cuttings, GSM, Color, Size) plus price, Save and Buy. The field label is stacked **above** its pill (`flex-col`), not inline: inline labels made each field ~154px and pushed Save/Buy off-screen.
- `FIELD_BOX_SHAPE` is **`h-6 w-[5.75rem]` with `text-[8px]`** (owner, 2026-12-08: every box the same and
  smaller), `pl-1 pr-4` on the trigger with a 10px chevron at `right-1.5`, and `h-11 w-[7rem] text-[9px]` on a
  coarse pointer. Field labels are `text-[9px] leading-none` with a `gap-px` stack. Measured at 1280 / 1366 /
  1440: all ten boxes are 92 × 24 px, nothing truncates ("Combed Cotton", "Single Jersey"), the bar does not
  scroll and the page has no horizontal overflow.
- The bar hides its scrollbar (`[scrollbar-width:none]`) and the price/Save/Buy group is `sm:sticky right-0` with `bg-bg`, so it stays reachable when the bar does scroll on tablets. Below `sm` the group is in flow — pinning it on a 390px viewport left only ~105px for the fields.
- Verify with CDP by reading `[data-editor-box]` labels/values and comparing `scrollWidth`/`clientWidth`; the cascade check is Print Method → Sublimation, which must turn Fabric Type into "Polyester" and Knit Structure into "Interlock".

## Google Sheet price import is deleted
- Prices are hand-entered only. `lib/sheet-prices.ts`, `app/api/admin/tshirt-prices/route.ts`, the "Google Sheet prices" panel in `AdminPosts.tsx` and `mergeSheetPriceRows` are gone; do not reintroduce a sheet link, a CSV fetch, or "the sheet defines the attributes".
- The post editor copy now says "price each combination by hand".

## Pricing Management (`apps/web/src/lib/pricing-combinations.ts`, `lib/admin-pricing.ts`, `components/admin/AdminPricing.tsx`)
- One price belongs to one **full valid combination** (Plan §4.5.1). `combinationsFor` builds the cartesian product of the scope's attributes and drops anything `isValidCombination` rejects, so the grid can never create Sublimation + Combed Cotton or Polyester + Single Jersey.
- Do **not** sort the combination rows by key: an alphabetical sort puts `2XL` first and breaks the chain order. Generation order (attribute order, last attribute fastest) is the intended reading order.
- Post scope reads/writes `post.prices` (shared with the Posts editor); product scope reads/writes `productPrices` (one row per stocked size). `scopeRows` / `scopePrices` / `scopeVersions` must agree on `rowKey(options, attributeKeys)` — a mismatch shows every row as unpriced.
- Prices parse `24000`, `24,000`, `Ks 24,000`; 0, negatives, `10,000,000`+ and non-numeric text are rejected with a message. Rows carry `version`, so a save built from a stale grid is rejected (`conflicts`) instead of overwriting; every applied change appends to `priceHistory`.
- CSV export is UTF-8 with a BOM (Excel needs it for Myanmar text). An unpriced row exports an empty Price cell and re-imports as "same" — that is what makes export → import a no-op. Import only previews; `importChanges` writes new/changed rows only.
- The price cell needs `bg-white`: the admin theme's global input styling otherwise paints it dark and the number becomes unreadable.
- Phone layout: below `sm` the table is replaced by grouped cards (`data-pricing-phone`), grouped by
  two selects (default `["print","material"]` → "Print Method → Fabric Type"). `groupRows` keeps
  first-appearance order, so sections follow the chain — never sort them. Filters and bulk live in
  `BottomSheet`s, and the staged-save bar is a sibling of the card (not inside it) so it survives
  the phone branch.
- Native checkboxes render as dark squares because the site sets a dark `color-scheme`; give them
  `[color-scheme:light] accent-[#4cae22]`.
- A phone search field inside the admin header needs `min-w-0` on its flex wrapper, otherwise its
  intrinsic width forces ~370 px of page at a 320 px viewport.
- Tests: `tests/admin-pricing.test.cjs`.

## Checkout address from the account (`apps/web/src/lib/account-profile.ts`)
- There is no customer table on the server, so the account record (email + delivery address) lives on
  the device under `mh-fashion-account-profile-v1`. `accountDeliveryAddress()` returns it only when all
  five parts are filled — a half-saved address must never make checkout look complete.
- Checkout hydrates in this order: account → device (`delivery-address.ts`) → newest order, records
  which one it used in `data-checkout-address-source`, and keeps the **Change** button that swaps the
  summary for the same editable fields. Never turn the summary into a read-only card: the owner's
  requirement is "filled in automatically, still editable".
- `saveAccountDelivery` updates an **existing** profile only (a guest is never given an account) and
  ignores an incomplete address, so a checkout edit can never wipe a good saved one.
- Account → Profile is a sidebar section (`SECTIONS` in `app/account/page.tsx`); the dashboard's
  *Edit Profile* tile must open it, not the settings list. The account card's name/handle come from the
  saved record (read after mount, like the clock) with the demo pair as fallback.
- Tests: `tests/checkout-account-address.test.cjs`.

## Price Table: dual currency, availability, stock
- Each variant row carries `priceKs` **and** `priceUsd` (two decimals) plus `availability`
  (*Available / Out of Stock / Temporarily Unavailable / Disabled*), `stock`, `sku`, `note`. Both
  currencies are typed by the admin and never converted into one another; a missing one makes the
  variant Missing price (red border) and unsellable (`hasFullPrice`, `variantSellable`).
- `effectiveAvailability` folds the row's own state, `optionAvailability[product][attribute][option]`
  and `productAvailability[product]` into what the customer sees; `stockTracking` on with quantity 0
  reads as Out of Stock. Availability stays separate from Active/Disabled.
- Views: All prices / Table / Matrix / Missing prices / Out of stock / Disabled variants
  (`data-pricing-view`), each backed by `filterVariants`. The Matrix is row-attribute × size with
  `data-pricing-matrix-kmk` and `data-pricing-matrix-usd` inputs per cell; the Table has
  `data-pricing-price` (MMK) and `data-pricing-usd` beside it, plus `data-pricing-availability`.
- Price inputs must carry `bg-white`: the global input style paints them dark. Sizes come from the
  product (`setProductSizes`), not the chain.

## Options & Prices = one manual price per variant (`apps/web/src/lib/pricing-variants.ts`)
- **Owner decision 2026-12-08: one screen.** The five overlapping modules (Product Types, Product Config,
  Attributes, Attribute Library, Price Table) are gone; `/admin/pricing` renders `AdminOptionsPricing.tsx`
  and every old route (`product-types`, `product-config`, `attributes`, `attribute-library`, `price-table`)
  only `redirect("/admin/pricing")`. Do not re-add a second sidebar entry or a tab strip — the owner said the
  workspace was too complicated.
- The screen is one product at a time: a product select, **What this product sells** (one row per chain
  attribute, ticked = sold, values as chips, an inline "add value" that goes through `applyChainPatch`), and
  **Prices** (one row per `variantRows` combination with Ks, USD and stock, saved by one button through
  `saveVariantChanges`). Only the attributes of the product's own preset (`SPEC_PRESETS[specPresetForProduct]`)
  plus its ticked ones are shown; the rest of the chain is behind `data-options-more`. Refused edits are
  rendered in `data-options-issues`, never dropped silently.
- Markers the tests use: `data-options-product`, `-summary`, `data-option-row`, `data-option-add`,
  `data-options-row`, `-ks`, `-usd`, `-stock`, `-save`, `-notice`, `-issues`, `-more`.
- A variant is one full specification combination **including the size**, and owns one price. Prices
  are manual only — never derive one from an attribute. `variantRows` builds every valid combination
  from `productPricingAttributes(data, product)` (Size always on, its options restricted to the
  product's own `sizes`), marks unpriced rows Incomplete, and reads/writes the same
  `productPrices` rows the Price Table and storefront use.
- Attribute values live in `productPrices[].options`; adding an attribute is
  `setProductAttributes`, so a new column/row needs no schema change. `SQL/0012_pricing_management.sql`
  documents the matching tables plus the transactional `set_variant_price` version check.
- Saving goes through `saveVariantChanges`: stale versions come back as `conflicts` (never overwritten),
  invalid/duplicate combinations as `duplicates`, and each applied change appends to `priceHistory`
  (product, options, old, new, actor, at) — the Price History tab reads `pricingHistory`.
- UI markers used by the tests/CDP: `data-pricing-tab`, `data-pricing-variant-row`,
  `data-pricing-price`, `data-pricing-matrix`, `data-pricing-matrix-row`, `data-pricing-history-row`,
  `data-pricing-attribute`, `data-pricing-attribute-row`, `data-pricing-message`.
- Price inputs need `bg-white`: the app's global input style paints them dark, which reads as a
  disabled cell. `AdminSelect` is `w-full`, so a fixed width needs `!w-[…]`.

## Price Table = a card per product type, a box per spec (`apps/web/src/lib/price-table.ts`)
- The owner rejected a size-by-category **matrix** and a price **per product**. The shipped shape is a
  **T-shirt card** holding one **box per spec** (Combed Cotton 180 GSM vs Cotton 220 GSM), each box with
  its own prices. Prices are set only in `/admin/price-table`.
- `productPriceType(product)` names the card (apparel → category; anything else → product name, so
  Phone Cover and Tote Bag stay apart). `productSpecKey(product)` names the box:
  `printMethod|fabric|knitStructure|cuttings|gsm|colors`, lower-cased. `specBoxes` / `boxMembers` /
  `productBox` / `boxPrices` are the accessors; identical specs share a box and its prices.
- Storage is still `productPrices` (one row per product and size). A box save expands onto **every**
  product of the box through `saveProductSheet` → `applyPriceChanges` (version check + `priceHistory`),
  and each product's `priceKs` becomes its box's lowest size. Do not reintroduce a `priceTable` field,
  a category map, or a per-product price input.
- `productSpec(product, products)` prints Product, Type, Print Method, Fabric Type, Knit Structure, MH
  Cuttings, GSM, Color. The four spec fields are optional on `AdminProduct`; an older stored catalogue
  takes the seed spec for its product id on read, and `seedPriceForSpec` adds Ks 100 per GSM above 160.
- Posting never types a price: `AdminProducts` shows `templatePrices(data, draft)` chips (the draft's
  own spec box, else the first priced box of its type) and `draftWithTablePrice` saves its lowest price.
- Tests: `tests/admin-price-table.test.cjs`.


## Universal Product Configuration Engine (`SQL/0015`, `lib/product-engine.ts`)
- The engine is **one** model for every product type: `product_types` (code, capabilities, editor profile,
  layout, pricing mode, inventory policy) + the shared attribute library + compatibility rules + variants.
  Never add a table, column or component per category. `Doc/PRODUCT-ENGINE.md` is the architecture and the
  phase plan; read it before touching any of this.
- `SQL/0012` still owns the pricing tables and functions; `0015` **extends in place** (`add column if not
  exists`) and adds the missing modules. Do not rewrite 0012.
- `product_types.capabilities` holds the eleven `supports_*` keys; a feature exists only when its type
  declares it. A type without `supports_editor` is sold as shown — that is the "purchasable but not
  customizable" case, not an error.
- Compatibility is `(parent, child, logic and|or, mode restrict|require|hide, values)`. `compatible_values()`
  in SQL and `compatibleValues()` in `lib/product-engine.ts` must stay identical: the storefront, the admin
  grid and the generator all read one of them. `reconcileSelection()` clears a child a changed parent no
  longer allows.
- Variant identity is `variant_signature(jsonb)` = sorted `key=value` joined with `|`; the TS twin is
  `variantSignature()`. `generate_product_variants()` only inserts new signatures, skips hidden attributes
  and keeps early stops for optional ones.
- `resolve_variant_price()`: a fixed `variant_prices` row wins, otherwise base + per-value surcharges with
  the product's rounding; MMK and USD are computed independently and never converted unless
  `product_pricing.convert_currency` is on.
- Publishing goes through `publish_product_configuration()` (refuses active variants missing a price,
  snapshots into `product_configuration_versions`, supersedes the previous one). `readinessReport()` /
  `canPublish()` decide what blocks: only `missing`/`error`, never `unsupported`/`warning`.
- Archiving is a status change (`archive_product()`), never a delete — orders, designs and price history
  keep their references.
- The storefront must render from `product_configuration(product_id)` and re-validate the chosen variant and
  its price on the server; client-submitted prices are never trusted.
- Tests: `tests/product-engine.test.cjs` (matrix, AND/OR, hide, stale child, generator, signature parity,
  pricing, sellability, readiness, and that the migration creates every table and function).
- **`SQL/0015` installs the tables it needs.** It begins with a prerequisites section that creates the 0012
  base tables (`attributes`, `product_attributes`, `product_variants`, `variant_options`, `variant_prices`,
  `product_availability`, `option_availability`, `price_history`), `set_variant_price()`,
  `sellable_variants`, `product_variant_prices()` and — only when 0007 never ran — `user_roles` +
  `is_super_admin()`, each with `if not exists` / `create or replace`. The owner reported
  `42P01 relation "public.attributes" does not exist` because 0012 had never been applied; do not remove
  that bootstrap and do not assume 0012 ran first. `0016` likewise creates 0001's legacy tables empty when
  they are missing.
- **The two attribute schemas are real.** 0001 created `attribute_types` / `attribute_values(attribute_type_id)`
  / `product_attribute_types`; 0012 created `attributes` / `product_attributes` and its own
  `attribute_values` definition **never ran** (the table existed), so a live `attribute_values` has the 0001
  shape. 0012/0015 is the canonical model; the 0001 tables are legacy but `getProductOptionGroups()` still
  reads them. `SQL/0016` migrates legacy rows into the canonical model and adds
  `product_option_groups(product_id)`, which reads canonical rows and falls back to legacy only when a
  product has none. Never add a third attribute table.
- Admin writes go through `lib/product-catalog.ts` (server only, service role) and
  `/api/admin/product-types` + `/api/admin/attributes`; `authorizeAdmin` runs before the body is read and
  an invalid draft answers `422` with `issues`. Multi-row changes call the database functions
  (`save_product_attributes`, `save_compatibility_rule`, `archive_attribute`) so they are one transaction
  and cannot orphan a priced variant.
- One currency is a **draft** price: `variantIsSellable`, `readinessReport` and
  `publish_product_configuration()` all require both, so admin validation, publish and the storefront agree
  even though `set_variant_price()` accepts one.
- Tests: `tests/product-catalog.test.cjs` (validators, cycle detector, migration guarantees, route guard
  order, the engine option mapper) and `tests/product-catalog-ui.test.cjs` (routes, nav/module/icon parity,
  API client, storefront engine read).
- **The engine keeps its API, not its screens.** `lib/catalog-client.ts` (Supabase session token, never the
  service key) and `/api/admin/product-types|attributes|product-config` still exist and are still guarded by
  `authorizeAdmin` + `RATE_LIMITS.adminWrite`; the admin UI for them was removed on 2026-12-08 in favour of
  the one screen, so a future engine UI is a new screen, not a revival of the five.
- `optionGroupsFromEngine()` in `lib/product-options.ts` maps `product_option_groups()` rows to page groups
  and keeps the attribute's own key, so a non-T-shirt attribute (Brand, Model, Case Type) needs no code.
  `getProductOptionGroups()` asks the engine first and falls back to the 0001 tables only when the function
  is missing.
- `ADMIN_NAV`, `ADMIN_MODULES` and `NAV_ICONS` carry **one** pricing entry (`pricing`, "Options & Prices");
  `public/manus-routes.json` lists `/admin/pricing` and is sorted by path. `tests/admin-menu.test.cjs`
  compares the nav to the module list, so add an id to both or to neither.
- The engine's assignment/rule writers (`save_product_attributes`, `save_compatibility_rule`,
  `saveAssignments` numbering `sortOrder` as `index * 10`) still exist in the repository and the API; they
  are reachable through the route, not through a screen. The compatibility model is per side — which parent
  values and which child values may be offered — so it is not a 2D matrix.
- Stock lives on the variant (`SQL/0017`: `stock_quantity`, `stock_tracking`, `low_stock_threshold`) and every
  change goes through `adjust_variant_stock`, which locks the row, clamps at zero and writes the
  `inventory_movements` row in one transaction. The configuration screen's Stock card reports
  `stock-not-installed` until the migration runs; do not fall back to summing movements, that hides the
  clamp.
- The product page narrows its boxes with the engine's rules: `getProductOptionRules(product.id)` reads
  `product_configuration`, and `narrowOptionGroups` keeps only the allowed child values once the parent is
  chosen (`and` intersects, `or` unions, an empty result is ignored so a box is never blank). `selectOption`
  clears a value a rule just refused and takes a single-value box in the same state update; the render uses
  `visibleGroups`, the price/cart key/`missingOptionKeys` keep the full `optionGroups`.
- The checkout re-checks each line through the **public** `POST /api/catalog/variant` (only catalogue UUIDs;
  demo products are not in Supabase) and refuses an order whose combination is gone, out of stock, or whose
  price moved. A deployment with no catalogue answers `configured: false`, and the checkout then skips the
  check instead of claiming it passed.

## Attribute chain (`apps/web/src/lib/admin-attributes.ts`, edited on the Options & Prices screen)
- `data.attributeChain` is the canonical §4.1 vocabulary (order, label, options, enabled). It is **not** the editor's chain: `lib/editor-attributes.ts` stays static until the editor is reopened (owner directive 1), and the screen says so.
- The chain drives the pricing grid's labels and column order (`scopeAttributes` ranks by chain position), and `tshirtPostDraftFrom(post, chainAsPostAttributes(data))` seeds a new post from the enabled attributes. Stored posts keep their own options — do not "normalise" them against the chain, or an admin edit would silently rewrite published posts.
- `applyChainPatch` refuses to remove an option that still prices rows, to switch off an attribute that prices rows, and to take an empty/duplicate label. It returns the untouched data plus `issues`; the UI renders those and writes nothing.
- Tests: `tests/admin-attributes.test.cjs`.

## Payments (`lib/payments.ts`, `lib/payment-webhook.ts`, `app/api/payments/*`)
- `applyPaymentEvent(order, event)` is the **only** place an order changes stage because of money. Paid → Confirmed, failed → Cancelled, refunded → Refunded. A replay changes nothing; a paid event never confirms a non-pending order; an amount that does not match `orderAmountKs` never confirms.
- The webhook verifies HMAC-SHA256 over `` `${timestamp}.${body}` `` from the **raw** request text (`request.text()`), rejects a timestamp outside 300 s, and records each provider event id once. Do not parse JSON before verifying — the signature covers the bytes.
- `POST /api/payments/intent` falls back to the demo provider when a provider's keys are missing and says so in `warning`; with `PAYMENTS_ALLOW_MOCK=0` it returns 501 with the missing variable names instead. Keys: `PAYMENT_WEBHOOK_SECRET`, `KBZPAY_APP_ID`/`KBZPAY_SECRET`, `WAVEPAY_MERCHANT_ID`/`WAVEPAY_SECRET`, `AYAPAY_MERCHANT_ID`/`AYAPAY_SECRET`, `CARD_ACQUIRER_KEY`.
- `POST /api/payments/simulate` is the demo provider's side: it signs a callback and feeds it through `handlePaymentWebhook`, so the demo exercises signature, replay and idempotency. It refuses a non-mock intent.
- Intents live in an in-memory map (`lib/payment-store.ts`), so a restart forgets open intents. That is fine while nothing is charged; it becomes a Supabase table with P0 item 1.
- Tests: `tests/payments.test.cjs` (Web Crypto is global in Node 22, so no Node-only crypto import).

## SEO structured data (`lib/structured-data.ts`, `components/JsonLd.tsx`)
- `serializeJsonLd` escapes `<`, `>`, `&` and U+2028/2029. Never inline `JSON.stringify` into the script: a product name containing `</script>` closes the element.
- `lib/site.ts` owns the origin policy (`getSiteOrigin`): https only, no credentials, no path, no localhost. With no configured origin, absolute URLs are simply omitted — never guessed, so a preview host cannot leak into a canonical. `guide-metadata.ts` re-exports it as `getGuideSiteOrigin` (a **relative** import, because the test loader only resolves `.`-relative specifiers).
- Product uses `AggregateOffer` with `priceCurrency: "MMK"` and numeric `lowPrice`/`highPrice`: the catalog carries a range, and a reversed range is repaired rather than emitted.
- The FAQ node is built from `INFO_PAGES.faq.sections` (heading = question), so the markup cannot drift from the copy; a section with no answer is dropped.
- Pages: Organization + WebSite in `layout.tsx`, Product + BreadcrumbList on `/products/[slug]`, FAQPage on `/faq`, Article + BreadcrumbList on `/guide/[slug]`. `/search` stays `noindex`.
- `NEXT_PUBLIC_SITE_URL` is inlined at build time. Until the deploy workflow passes it (a repository variable plus an `env:` on the "Build OpenNext Worker" step), canonical links and JSON-LD `url` stay off — that is correct behaviour, not a failure. A PAT without the `workflow` scope cannot push a change to `.github/workflows/`, so that edit needs the owner.

## Account orders (`lib/my-orders.ts`, `app/account/page.tsx`)
- Orders live in the same browser store as the admin demo data (`mh-fashion-admin-demo-data-v1`), read through `useAdminDemoData()` (`useSyncExternalStore`).
- **Filter on `checkoutKey`.** The seed contains ~26 demo orders for the admin preview; only an order the checkout created has `checkoutKey`, so `myOrders()` is what the customer sees. Showing `data.orders` directly puts fake orders in a customer's history.
- `myOrders()` copies before sorting; `readAdminDemoData` caches the object, so sorting in place would reorder the admin's list too.
- `formatOrderDate` builds the month name from a fixed table: en-GB renders September as "Sept" in some ICU builds, and the server and the browser must print the same text.
- The card header is two rows below `sm` (`basis-full` on the identity block, then badge + total). A plain `flex-1` identity block shrinks to one word per line on a phone.

## Wishlist (`lib/wishlist.ts`, `lib/wishlist-context.tsx`, `app/wishlist/page.tsx`)
- The list is a **snapshot** of the saved products in `localStorage` (`mh-fashion-wishlist`), not a live catalog query: `/wishlist` must render with no server and no Supabase credentials. The page says the price shown is the saved one.
- `wishlist.toggle(product)` is a toggle, never an append. `normalizeWishlist` drops an entry without id/slug/name, collapses duplicates and caps at `WISHLIST_LIMIT` (100); a non-numeric price becomes 0 so `toLocaleString` cannot print `NaN`.
- The provider must not write before it reads (`if (!loaded) return;`), or the first render's empty array overwrites a saved list.
- `ProductCard` reads `useWishlist()`; never reintroduce a private `useState` heart — the saved page would not see the tap. The button carries `data-wishlist-toggle={id}`, `data-wishlisted` and `aria-pressed`.
- Header heart is a link to `/wishlist` with `data-wishlist-count`; `MobileNav` links the same route.

## Catalog search (`lib/products.ts`, `app/search/page.tsx`)
- `normalizeSearchQuery` keeps `\p{L}`, `\p{M}`, `\p{N}`, spaces and `'&.+-`. The `\p{M}` matters: without it a Myanmar term loses its combining marks (`အင်္ကျီ` → `အင က`). Commas, brackets, `%` and `_` are stripped because they are PostgREST `or()` syntax.
- `searchProducts` sends one request: `or=(name.ilike.%t%,sub_brand.ilike.%t%,product_type.ilike.%t%)`, and refuses a term shorter than two characters.
- Three entry points must keep working: `[data-header-search="desktop"]` (lg+, React `router.push`), `"compact"` (md–lg dropdown, same handler), and `"mobile"` in `MobileNav` (a native GET form). The phone form must not carry an `onSubmit` that closes the dropdown — React unmounts the form mid-submit and the browser cancels the navigation, so Enter does nothing.
- `/search` is `noindex, follow`; the empty state offers collection links and "Popular right now".
- To see real results locally without credentials, point `NEXT_PUBLIC_SUPABASE_URL` at a stub PostgREST server and restart `next start`. Remember to restart without it afterwards: the guide tests read the same client, so a stub that only answers `products` makes three `guide-http` tests fail with "no posts".

## Storefront information pages (`lib/storefront-info.ts`, `components/InfoPage.tsx`)
- All copy lives in `INFO_PAGES`; the eight routes (`/about`, `/faq`, `/shipping`, `/returns`, `/size-guide`, `/terms`, `/privacy`, `/cookie-policy`) are three-line wrappers around `InfoPage`. Edit the content module, not the pages.
- `draft` on a page renders the amber "draft for legal review" banner. Terms, Privacy and Cookie Policy carry it until a lawyer signs them off; do not remove it without the owner's word.
- `/best-sellers` redirects to `/popular` — one ranked list, no duplicate page.
- `/contact` is the §8.1 claim channel: `ContactForm` composes a `mailto:` (topic, order number, design, message) and never claims to have sent anything. The address is `NEXT_PUBLIC_CONTACT_EMAIL`, falling back to a placeholder the owner must replace.
- `tests/storefront-info.test.cjs` fails when a footer link has no route, when the legal pages lose their draft banner, or when the payment/delivery/takedown facts drift from the plan.

## Checkout (`lib/checkout.ts`, `components/CheckoutClient.tsx`)
- `placeOrder(data, draft)` is the only writer of a storefront order. The draft carries `idempotencyKey`; the order stores it as `checkoutKey`, and a repeat submit with the same key returns the **first** order (`created: false`) instead of adding a second one. The page keeps the key in `sessionStorage` (`mh-fashion-checkout-key`) so a refresh reuses it.
- A new order starts at **Pending Payment**; `confirmPayment` is the demo stand-in for the provider webhook and refuses anything that is not pending. Do not create orders at `Confirmed`.
- The delivery fee is **not** invented: the summary says it is quoted by MH Delivery, because that API is not connected. Do not add a flat fee to make the total look complete.
- `AdminPaymentMethod` now includes `Visa`; `CHECKOUT_PAYMENTS` deliberately has no cash on delivery (Plan §8).
- The cart's Checkout button is a link to `/checkout` (`data-cart-checkout`); it used to be a dead button.
- Tests: `tests/checkout.test.cjs`.

## Jersey mapping (`lib/admin-jersey.ts`, `components/admin/AdminJersey.tsx`)
- `data.jerseyStyles` holds one worn photo path plus a quad per panel (Plan §4.4). Corners are **percentages of the photo**, ordered top-left, top-right, bottom-right, bottom-left; `panelPath` turns them into the preview path.
- `panel.view` is derived from the key: only `back` belongs to the back photo. `panelIssues` refuses a corner outside 0-100, a quad under `MIN_PANEL_AREA` (25 %², shoelace) and a panel on the wrong view.
- `JERSEY_REQUIRED_PANELS` is `front-left`, `front-right`, `back`; `completePanels` fills the rest so a new style validates immediately.
- Corner edits save on every valid change (the preview and the export must never disagree); an invalid quad is refused and the reason is shown, so the stored zones stay printable.
- `removeStyle` keeps the last style. `duplicateStyle` rewrites the photo path to the copy's id, matching `jersey-mockups/<id>/worn_photo.png`.
- Tests: `tests/admin-jersey.test.cjs`.

## Loyalty (`lib/admin-loyalty.ts`, `components/admin/AdminLoyalty.tsx`)
- `data.loyalty` = `{ rules, tiers, milestones }` (Plan §9). `createSeedLoyalty()` is both the seed and the reset target; `readAdminDemoData` falls back to it when a stored blob predates the field, so an old `localStorage` entry does not lose the module.
- `spendPoints` spends **daily first, then the kept purchase points**, and returns the shortfall instead of clamping silently. `expireDailyPoints` clears only the daily bucket.
- `tierFor` sorts by `minSpendKs` before matching (admins may leave rows shuffled) and the boundary is inclusive; validation requires the cheapest tier to start at Ks 0 or a new shopper has no tier.
- `removeTier` refuses a tier that demo customers sit in (`tierUsage` over `aggregateCustomers`), naming them; `saveTier`/`saveMilestone` run `validateLoyalty` first and return the untouched data plus issues.
- Seeded tier thresholds (100k / 200k) are chosen so the demo customers actually land in Silver and Gold — a threshold above the top demo spend leaves every usage column at 0 and the guard untestable.
- Tests: `tests/admin-loyalty.test.cjs`.

## Delivery Settlement Report (`lib/admin-settlements.ts`, `components/admin/AdminSettlements.tsx`)
- `data.deliveries` seeds one row per order in `Handed to Delivery` / `Out for Delivery` / `Delivered` / `Refunded`; `feeKs` is what the shopper paid, `costKs` what the courier is owed.
- `markDeliveriesSettled` is idempotent and keeps the **first** stamp, so a re-run cannot rewrite history; `unsettleDeliveries` clears it. Both return new data, never mutate the input.
- Returns keep their cost, which is why a returned parcel shows a negative margin — do not clamp it.
- `buildSettlementCsv` writes a BOM, one line per delivery, a `Total` line and one `Subtotal <courier>` per courier.
- Tests: `tests/admin-settlements.test.cjs`.

## Design takedown (`recordDesignTakedown`)
- Designs → Takedown records claimant + note, sets the design to `Hidden` and appends to `designTakedowns`; the row shows a `Claim` badge.
- Owner rule (2026-11-21): a takedown never touches `orders` — a paid order is still produced and delivered. `recordDesignTakedown` returns `{ ...setDesignStatus(...), designTakedowns: [...] }` and nothing else; `tests/admin-takedown.test.cjs` asserts the orders are byte-identical afterwards.
- Tests: `tests/admin-takedown.test.cjs`.

## SVG-built 3D garment (`lib/svg-garment.ts`, `lib/fabric-normal-map.ts`, `SvgShirtSurface`)
- **Experimental, off by default.** `USE_SVG_BUILT_TSHIRT` in `EditorMockupPreview.tsx` is `false`, so the
  authored GLB stays the shipped 3D look. The SVG-built surface is wired, type-checked and reachable by
  flipping that one constant; do not switch it on until the comparison against the GLB passes.
- The mesh is built from the four panel paths: the body is lofted from the `front-body` silhouette (rings of
  a superellipse with a 0.32 depth ratio), the sleeves are tubes built from the flat sleeve patterns and
  angled down, and the collar follows the front/back necklines. Folds are deterministic radial modulation
  (`foldScale`), not noise, and the geometries carry a tube UV so `createFabricNormalMap` (procedural weave +
  broad folds) gives the surface relief the GLB gets from its scanned maps.
- What it does not do yet (the reasons it is off): the sleeve is a tube pushed into the armhole, so the
  armpit shows a notch instead of a set-in sleeve cap; the shoulder band is a flat annulus, not a sloped
  shoulder; the crew neck reads as a dark slot. Fixing those needs sewn panels (the armhole edge stitched to
  a sleeve cap), not more loft constants. A front/back sheet triangulation was tried and rejected: the
  subdivided sheets render with a large flat quad and folded shoulders.
- `createFabricNormalMap` is shared by the SVG surface only. The GLB keeps its own normal/roughness maps.
- HiDPI: every `WebGLRenderer` in this file sets the canvas CSS size to `100%` after
  `setSize(..., false)`. Without it the canvas displays at device pixels, so a 2x screen shows only its
  top-left quarter (measured: 544x660 canvas in a 272x330 card).

## Realistic SVG garment appearance (`lib/garment-appearance.ts`, `components/GarmentRealisticLayer.tsx`)
- The original SVG paths are the only geometry. `GarmentRealisticLayer` draws the garment's own `d` strings and
  adds fabric passes on top; it never redraws, resizes or renames a path. `garmentPalette`, `garmentZones` and
  `zoneStrokes` derive colour and fold geometry from a component's own bounds, so the SVG stays the source of truth.
- Two modes: `fill` (the renderer paints the base colour — a standalone mockup) and `overlay` (the 2D SVG mockup
  keeps its `<image>` and only adds the shading passes, so any extra layer in an R2 SVG survives).
- Passes, in paint order: base fill (fill mode), diagonal key/fill volume gradient, side and hem shadows, chest
  sheen, knit pattern, `feTurbulence` grain (`mix-blend-mode: overlay`), wrinkle strokes warped by
  `feDisplacementMap`, collar shadow, inner edge shadow, rim light. Shadow opacity is scaled by `palette.shade`
  (0.35 white … 1 black) so a white shirt does not turn grey and a black one still shows form.
- `GARMENT_LIGHT` is fixed; a colour change must never move the key/fill/rim direction.
- The 2D mockup card mounts it for the T-shirt only (`product === "T-Shirt"`). A second pass after the artwork is
  clipped to the print area (`data-editor-mockup-print-shading`, `realism={0.5}`), so the print picks up the
  fabric's folds instead of reading as a sticker. The clip ids come from `useId()` because the surface can mount
  twice.
- Zones are fractions of each component's bounds in `ZONE_TABLE` (body / sleeve / neck), so the front and back
  panels get the same construction without a per-side table. Add a zone there, never in the component.
- `components` is memoized in `MockupSvgSurface` (`useMemo` on `config`), so dragging artwork does not rebuild the
  fabric layer. The filters themselves are static; do not put a per-frame value in a filter attribute.
- This is appearance, not 3D: no rotation, no true perspective. Front/back consistency and rotation stay with the
  GLB card. The spec's original layer ids (`Font_Print`, `Back_Print`, `Font_Body`, `Back_Body`, `Right_Sleeve`,
  `Left_Sleeve`, `Neck_Rib`) are not in `public/editor/mockups/2d/tshirtpatten.svg` (it has `front-body` /
  `back-body` / `left-sleeve` / `right-sleeve`); the renderer takes roles, so the owner's original 7-layer SVG can
  be dropped in without changing the engine.
- Tests: `tests/garment-appearance.test.cjs` (palette order, shade factor, zones in bounds, stroke geometry,
  fixed light, deterministic noise, and the wiring in `EditorMockupPreview`).

## Product page preview (`components/ProductMockupPreview.tsx`)
- **There is no hover zoom.** Hovering the picture used to scale it to 2.4x under the pointer (`trackZoom`,
  `ZOOM_SCALE`, a `transform` on `[data-product-zoom-layer]`); the owner removed it. A click or a tap opens the
  lightbox (`[data-product-lightbox]`) and the Zoom pill does the same. The zoom layer still wraps the artwork,
  because the design overlay rides inside it — keep the element, drop the transform.
- The media column is `minmax(0,640px)` on `lg`. The photo box is **landscape**, never square: `h-[170px]` on phones, `sm:aspect-[16/10]` above, so the media block costs one photo's height and nothing more. The box is white while a photo is showing (mockups ship on white) and `bg-bg` for the placeholder.
- The thumbnails are a **rail on the left**, not a strip underneath: `data-product-thumbs` is `absolute inset-y-0 left-0` inside the box's wrapper, the photo gets `ml-12 sm:ml-16`, and the rail scrolls internally with `[scrollbar-width:none]`. Tiles are fixed `h-11 w-11 sm:h-14 sm:w-14` — sizing them with `w-full`/`aspect-square` let a classic scrollbar narrow the rail and squash them to 41px.
- One tile per colour, `data-product-thumb="<Colour>"`. A tile shows that colour's mockup photo when the bucket has one and its swatch (`data-thumb-swatch`) otherwise, so the rail never collapses to nothing. Clicking a tile selects the colour (`onSelectColour`), which also updates price and the swatch row — it is not a separate "gallery" state. The rail renders for the 3D T-shirt as well (it used to be hidden there), so the colour photos sit beside the 3D garment; the 3D viewer fills the remaining box and must stay inside it.
- **The rail is the product's close-ups and the media box follows it** (owner, 2026-12-08). The 3D garment is the default view; picking a rail tile also sets `show3d = false`, so that colour's R2 photo takes the media box, and the round rotate button (`data-product-3d-switch`, the same `ProductRotation3DIcon` glyph, `marker={false}` so it does not read as the drag handle) brings the garment back. `show3dView = useProduct3DMockup && (show3d || !src)` means a look with no photo keeps the 3D view instead of an empty box, and `candidates` is `[]` while `show3d` is on, so a T-shirt requests no look photos until a tile is picked. The enlarged lightbox renders the same `show3dView` branch, so it shows the photo the customer is looking at.
- The `NEW` badge sits top-**right** (`right-3`); at `left-3` it landed on the thumbnail rail.
- The 3D branch's **Zoom** pill is `bottom-2 right-2`, not top-right: at the top it sat over the box edge and
  the garment's shoulder, and the bottom-centre already holds the rotate icon, so the corner is free.
- Tiles must not fall back to the `default` look: `mockupCandidates(..., { includeDefault: false })` keeps every colour from showing the same generic photo. The main image keeps the full chain plus the catalog image.
- Zoom: hovering with a mouse scales the zoom layer to `ZOOM_SCALE` (2.4) around the pointer (`data-product-zoom-layer`, transform-origin in %); leaving resets it. A click or a touch tap opens the lightbox (`data-product-lightbox`, `role="dialog"`), closed by the X, the backdrop or Escape. The design overlay lives inside the same transformed layer, so it zooms with the shirt.
- When nothing resolves (no catalog image, no R2 mockup — the current production state for most products) the box shows the selected colour's swatch and "Mockup photo coming soon" instead of an empty rectangle.
- Tests: `tests/product-mockup.test.cjs` (candidate order, default-look exclusion, preview wiring).

## Guide page density (`app/guide/page.tsx`, `components/guide/GuideCard.tsx`)
- Phones get a **row** card, not a cover image: a 72px thumbnail plus title/meta, `h` ≈ 90px. A full-width `aspect-[1.7/1]` cover made every card taller than the phone screen (368px).
- The card's category badge and read-time chip are `hidden sm:inline-flex` because the phone thumbnail is too small to hold them; the phone row prints the category as an inline pill instead.
- The phone category row scrolls horizontally (`overflow-x-auto`, `[scrollbar-width:none]`, fixed `w-[74px]` items). With `flex-1` items the seven labels overlapped and were clipped by `overflow-hidden`.
- Desktop cards use `sm:aspect-[1.9/1]` covers and `p-3`; the hero is `min-h-[124px]` on phones.

## Order print sheet (`lib/order-print.ts`, `components/admin/AdminOrders.tsx`)
- Opening an order shows a **Print sheet** block (`data-order-print-sheet`): per line the colour, size, material, GSM, fit, sleeve, print method, placement, print size in cm, design name, plus the artwork thumbnail (`data-order-design-preview`, a `data:image/svg+xml` URL) and an SVG download button.
- `AdminOrderItem` carries the spec (`material`, `gsm`, `fit`, `sleeve`, `printMethod`, `design`); `AdminOrder.shipTo` carries the address. The fields are optional so orders stored before the sheet existed still load — `backfillOrderPrintSpec` fills them from the product catalogue and seed designs when the store is read, so no order opens with blanks.
- Designs are stored **as SVG sized in centimetres** (`buildDesignSvg`: `width="28cm" height="35cm"` + a `viewBox` in artwork units) and are drawn from the stored layer boxes, so the file the press opens is exactly the layout on the order. Never hand-write artwork next to the layers — they would drift.
- `AdminOrderDesign` carries `ink`, `unitsPerCm` and `layers` (`name`, `kind`, `x`, `y`, `width`, `height`, `rotation`, `scale`). `designLayerSize` converts a layer to centimetres (0.1 cm steps); the drawer (`data-order-design-layout`), the print sheet and the CSV all read it.
- Text layers shrink their font to fit the layer box (`width / (label.length * 0.56)`), otherwise the artwork paints wider than the box the layout table reports.
- `design.mockup` records where the print area sits on the garment: mockup name, flat garment size in cm and the print-area origin (`printAreaXCm`/`printAreaYCm` from the top-left). `designMockupPlacement` derives it from the size table (`GARMENT_SIZES_CM`) and the placement; `buildMockupDiagramSvg` draws the garment with the print area and every layer box. The drawer (`data-order-design-placement`), the A4 sheet and the CSV all show it — a design without it cannot be lined up on the press.
- `orderArchiveEntries` is what the "Print files ZIP" button downloads: `print-sheet-<id>.html`, `print-spec-<id>.csv`, `manifest.json` and `designs/<file>.svg` plus `designs/<file>-mockup.svg` per design. `lib/zip.ts` is a dependency-free stored (uncompressed) ZIP writer — keep it that way rather than adding a library to the admin bundle; `tests/order-archive.test.cjs` reads the archive back with its own central-directory parser and checks every CRC.
- `manifest.json` is the machine-readable order: customer, ship-to, totals, per-item spec and, per design, the print area, mockup origin and every layer with both artwork units and centimetres.
- `orderPrintRows` is the single column list for both the drawer's "Print spec CSV" and the sheet; do not re-add a second, thinner `productionRows`.
- `buildOrderPrintSheetHtml(order)` returns a standalone A4 document (spec tables, ship-to, artwork, design-file list, totals) with `@page { size: A4 }`; `openOrderPrintSheet` writes it into a new window and calls `print()`. Headless Chromium blocks the popup, so verify the sheet by rendering the HTML string from Node (see `tests/admin-order-print.test.cjs`).
- Design artwork is inline SVG (`orderDesignArtwork`), so preview and download work without a bucket. Escape every interpolated value with `escapeHtml` — a design or customer name must not be able to inject markup.

## Product page trust row (removed)
- The product page used to carry five static promises (Free Delivery, Secure Payment, Easy Returns, 24/7 Support, Seol Support). They are gone: delivery is being handed to the **MH Delivery API**, so the site must not advertise a shipping rule it does not control. `tests/product-trust-row.test.cjs` fails if the copy or its icons come back.
- The Shipping & Returns tab still carries the written policy text; change it only when the MH Delivery terms replace it.
- The admin **Free delivery from (Ks)** setting is gone as well: delivery pricing belongs to the MH Delivery API, so `AdminSettings` no longer has `freeDeliveryThresholdKs`.

## Ready-made products and the Nyein brand
- `is_customizable` is the switch: `none` means the piece is sold as shown. `isDesignEditable()` in `apps/web/src/lib/product-editing.ts` is the only reader, and `ProductDetailClient` uses it to (a) hide the **Edit Design** link so the row drops to two buttons, (b) skip the editor draft so no draft artwork is painted on a ready-made product, and (c) show the `data-ready-made` note.
- A ready-made product is still fully buyable: size, colour, material, GSM, Buy Now and Add to Cart stay.
- `/nyein` lists the `Nyein` catalogue line through `getProductsBySubBrand("Nyein")` (`sub_brand` column, case-insensitive). The page is no longer a placeholder; it shows the count, a card grid, and an empty state that points at `/new`.
- `Product` gained `subBrand`; every product select must list `product_type, sub_brand, is_customizable` or the cards lose the flags.

## R2 asset packs: the mockup is three files in the bucket (`lib/r2-assets.ts`)
- The owner uploads a product's mockup to R2, not to `public/` (2026-12-17):
  `GLB/<Family>/<series>/<model>/<file>.glb`, `mockups/<Family>/<series>/<model>/<file>.svg` and
  `designs/<Family>/<design name>.svg`. The sample pack is the iPhone 6:
  `GLB/Phones/iphones/iphone6/iphone-6.glb`, `mockups/Phones/iphones/iphone6/iphone-6.svg`,
  `designs/Phones/iphone-6 Design 1.svg`.
- `R2_ASSET_PACKS` names one pack per product (`r2AssetPackFor(product, variant)`; an exact variant wins,
  else the product-level pack). Folder segments keep the owner's case and spaces and are only
  percent-encoded (`r2EncodeSegment`); `isSafeR2Segment` refuses `/`, `..`, a leading dot, URL syntax, a
  trailing space/dot and names over 64 characters, so a pack cannot address another host or escape its prefix.
- `editorMockupFor(product, variant)` overlays the pack's URLs on the built-in definition, so `PHONE_MOCKUP`
  keeps its local `svgUrl`/panels as the fallback and a product with no pack is unchanged. The T-shirt pack
  points at the two files already in the bucket (`mockups/t shirt patten.svg`, `models/t-shirt.glb`) so the
  structured layout can be uploaded later without a code change. **`models/t-shirt.glb` is 404 on R2 today**;
  the shelf file is the working fallback.
- The bucket answers **no CORS header**, so neither the GLB nor the SVG text can be fetched cross-origin by
  the browser. The GLB goes through `/api/image-proxy?type=model&url=…` (`.glb` only, bytes must start with
  `glTF`, 32 MB cap, answers `model/gltf-binary`); the mockup SVG goes through the existing image proxy and the
  design through `/api/design-svg`.

## A print-area mockup SVG is the surface (`lib/svg-mockup.ts`)
- The shop's exporter writes the print area, not the garment: `print-area-back` plus red/blue guides and no
  `front-body`/`back-body`. `parseSvgMockup` then reports `printOnly: true`, turns the area into the panel
  (back → `back-body`, front → `front-body`), sets `continuation: false` (it is the whole surface, not a wrap
  print) and `relative` 0,0,1,1.
- `mergeSvgMockupConfig` replaces the built-in panels with that one and sets `hideSourceImage`, so
  `MockupSvgSurface` fills the panel path with the definition's `caseGradient` instead of painting the drawing
  (its guides are not product art).
- `liveMockupPanel(config)` is the one answer for "which panel does the canvas mirror": the front print when
  one exists, else the file's own panel. `EditorCanvas` and `ThreeDPreview` both call it; a hard-coded
  `front-body` put a phone's live artwork on a panel the case does not have.

## A named print mesh is the 3D print area (`lib/glb-panel-mapping.ts`)
- The exporter names the printed surface `Print_Back` / `Print_Front` / `Print_Left_Sleeve`.
  `printPanelForMeshName` maps the name to a panel; `printPlaneFromGeometry` measures that mesh in the
  canonical frame (thinnest axis = normal, sign from the mesh normals) and returns its rectangle, so a new
  product needs no mapping constants.
- In `GLBGarmentSurface` a panel with a print plane gets a textured `PlaneGeometry` at
  `projectPlacementToPrintPlane(...)` instead of a `DecalGeometry` cut into a garment silhouette; the plane is
  offset `0.001` along its normal. The named print mesh is hidden and the model keeps its **authored**
  materials — tinting it with `garmentColor` turned the white case red.
- The sample design (`sampleDesignUrl`, the pack's `designs/…svg`) fills the plane while the canvas is empty.
  It is loaded through `/api/design-svg`, which strips the Illustrator `Layer_1` (print-area shape + guides)
  and the C2PA `<metadata>`, so a guide can never print. `stripDesignGuides` removes the group by matching
  nested `<g>`s, not by a regex to the first `</g>`.
- **A DTD entity is a fatal error.** The owner's export declares `xmlns:x="&ns_extend;"` with those entities
  defined only in its `<!DOCTYPE>`, which the route strips, so the browser refused the whole file (`[object
  Event]` on the texture, a broken `<image>` on the 2D card). `ENTITY_NAMESPACE` drops every
  `xmlns:<prefix>="&<entity>;"` declaration; only `xmlns:xlink` (a real namespace) survives.
- **An SVG with no `width`/`height` decodes at 150 px tall**, so the design arrived as a 73 × 150 texture on
  the case and a blurry picture on the 2D card. `withIntrinsicSize(svg, 2048)` writes a size from the
  `viewBox` (the phone design becomes 993 × 2048) and the route returns it.
- **An empty canvas still serializes artwork.** `serializeArtworkSvg` copies the export group, which holds a
  wrapper `<g>` per layer even when nothing is painted (175 characters), so `Boolean(liveArtworkSvg)` is true
  on a blank canvas. `liveHasArtwork` reads the layers (`designLayersHaveArtwork(live.layers)`, and
  `EditorCanvas` passes `live` to the 3D card too) and falls back to `ARTWORK_ELEMENT.test(liveArtworkSvg)`
  for a painted element. Testing the string's truthiness hid the shop's sample design on the 3D card in
  production while a local run happened to show it — a timing accident, not a working feature.
- The 2D sample is masked with `<mask>` (not `clipPath`): `tests/glb-mockup.test.cjs` forbids a `clipPath` in
  `MockupSvgSurface`, because placed artwork must stay visible past the print area.
- Tests: `tests/r2-assets.test.cjs`, `tests/design-svg.test.cjs`, the print-plane cases in
  `tests/glb-panel-mapping.test.cjs`, and the print-only cases in `tests/svg-mockup.test.cjs`.

## R2 storage (`Doc/R2-STORAGE.md`)
- Bucket `mh-fashion-assets`, public origin in `NEXT_PUBLIC_R2_PUBLIC_URL`.
- Layout: `mockups/product/<product-slug>/<look>.<webp|png|jpg>`, `mockups/editor/<garment-slug>/<look>.<webp|png|jpg>`, `mockups/3d/<product-slug>/<look>.<webp|png|jpg>` + `models/<product-slug>.glb` (reserved for the 3D viewer), `designs/<design-slug>.svg`, `posts/<post-slug>.svg`, `orders/<order-id>/...`.
- **Two mockup sets, never mixed.** The catalogue (`ProductMockupPreview`, pinned with `set: "product"`) uses `color[-fit][-sleeve]`, 4:5 portrait, print area at 30% left / 22% top / 40% wide / 46% tall. The editor uses `editorMockupCandidates()` with `color[-gsm]` under `mockups/editor/<garment-slug>/` (`t-shirt`, `phone`), 1:1 square and flat.
- The pre-split flat layout `mockups/<slug>/<look>.<ext>` is still tried **after** `mockups/product/...` (catalogue only); the editor never falls back to it, because a 4:5 photo does not fit a square panel.
- Size never enters a look key; extensions are tried in the order `webp, png, jpg`.

## Planning decisions (2026-11-21, `Plan/PLAN.md`)
- **Editor work follows Part II of `Plan/PLAN.md`.** An item starts only when the owner says so; items marked done or approved there are released. Do not change editor behaviour outside Part II, and do not put editor work anywhere else in the plan. `Plan/PLAN.md` §6 summarises and links; §16's register has no editor items.
- Prices are hand-entered in the **Pricing Management** UI (`Plan/PLAN.md` §4.5.1, Web + Phone). The Google Sheet price import is removed — do not reintroduce a sheet link, a CSV fetch, or "the sheet defines the attributes".
- **Only admins upload to R2**, through the admin dashboard; the form generates the key. One key pattern only (`Plan/PLAN.md` §12, `Doc/R2-STORAGE.md`).
- Canonical attribute names: Print Method / Fabric Type / Knit Structure / MH Cuttings.
- UI copy ships in EN and MM; the switcher is in the header pill and the mobile drawer.
- Copyright/takedown policy lives in `Plan/PLAN.md` §8.1 (MH Fashion sells the design, does not own it; claims lead to a takedown; Designs → Hide/Delete with a record).

## Print bundle and delivery (`lib/order-print.ts`, `lib/delivery.ts`)
- `print-files.zip` carries `README.txt`, `print-sheet-<id>.html` (press), `invoice-<id>.html` (customer receipt, A5), `print-spec-<id>.csv` (one row per line), `measurements-<id>.csv` (one row per design layer, cm), `manifest.json`, `delivery-<id>.json` and `designs/*.svg` + `designs/*-mockup.svg`. `Doc/PRINT-BUNDLE.md` lists every column. Adding an entry means updating the exact-list assertion in `tests/order-archive.test.cjs`.
- `orderMeasurementRows()` is the single source of the layer measurements: print area, units/cm, layer X/Y/width/height in cm, rotation and scale. The sheet, the CSV and the manifest all read the same `designLayerSize()` numbers, so they cannot drift.
- The receipt and the print sheet are self-contained HTML: they print through the browser's own dialog (Ctrl+P → save as PDF), so there is no PDF library and no font to ship.
- The receipt never invents a delivery fee — the line reads "Quoted by MH Delivery" until MH Delivery returns a price.
- `buildDeliveryQuoteRequest(order)` is the JSON MH Delivery prices from: consignee name / phone / email / address line / township / city, per-item size + colour + quantity + weight, parcel totals and the COD amount. `deliveryQuoteJson` / `downloadDeliveryJson` are the file, and `Doc/MH-DELIVERY.md` is the contract. Weights come from `UNIT_WEIGHT_GRAMS`; change them when the courier publishes real ones.
- `NEXT_PUBLIC_MH_DELIVERY_URL` is read into `MH_DELIVERY_QUOTE_ENDPOINT`, which is empty until MH Delivery supplies the URL, so no request is sent yet.

## Cart lines (`lib/cart-items.ts`, `lib/cart-context.tsx`)
- A cart line is keyed by `cartItemKey(productId, variant)` — product id **plus** size, colour, material, GSM, fit and sleeve. Two adds with any different value are separate lines; only an identical combination increments. Merging by product id alone collapsed different variants into one line and lost the variant entirely.
- `CartItem` carries `key`, `variant` and an optional `unitPriceKs` (the variant price the product page computed). `cartLineTotal`/`cartSubtotal` prefer `unitPriceKs` and fall back to `priceMinKs`.
- Both cart surfaces (`CartBox`, `CartPageClient`) render `[data-cart-line]` with `[data-cart-variant]` and call `updateQuantity`/`removeItem` with `item.key`. Never key by `item.id`.
- The product page requires size and colour before adding (`data-add-to-cart`), and shows `[data-variant-warning]` otherwise, so no line reaches the print desk without a size or colour.
- `normalizeCartItems` gives pre-variant carts a key per stored line instead of collapsing them.

## Adjustments panel mock-up (`apps/web/public/editor-adjustments-mockup.html`)
- Plan E22 waits on the owner reviewing this page before the panel is rebuilt. It is one self-contained file (inline CSS and JS, no network requests) served at `/editor-adjustments-mockup.html`; open it with any static server or straight from disk.
- Switches set `data-lang` (en/mm), `data-theme` (dark/light) and `data-device` (desktop/phone) on `<html>`; CSS shows one of each pair. On a phone the panel is a bottom sheet sized by `data-sheet` (peek/half/full).
- Size rules that are easy to break again: `.stage { flex: none }` (a flex basis made the phone sheet measure against a 129 px stage), `.canvas { flex: none }` on a phone (a column stretch overrode its aspect ratio), and `.panel__head, .tabs { flex: 0 0 auto }` (shrinking clipped the tabs).
- Number fields need `flex: 1; min-width: 0` inside `.field`; `width: 100%` collapsed them to one digit. Paired rows use `.row--stack` so the caption sits above the two fields.
- `tests/editor-adjustments-mockup.test.cjs` holds the file to the plan: every control the item lists, no font size under 11px, a 320px panel, three sheet heights, and Myanmar labels present.
- The Myanmar wording is a first pass for the layout check (words reused from `lib/i18n.tsx` where possible); the shop's copywriter finalises it.

## Deployment (important)
- Production deploys run through `.github/workflows/deploy-cloudflare.yml` on push to `main`.
- The job's **first step** verifies the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets. If either is missing it exits 1 and every later step is skipped, so **the Cloudflare Worker is never deployed**.
- As of 2026-11-18 the repository had **no Actions secrets configured**, so the GitHub workflow's deploy step failed. A merged change still reaches production: the Cloudflare **Workers Builds** integration deploys `main` on its own. Verified 2026-11-21 — push `93d8ffe` appeared at `https://mhfashion.mhfashionmm.workers.dev` about two minutes later (`/nyein` served the new footer class). Check the live URL before blaming a deploy.

## CI notes
- The `Workers Builds: mhfashion` check fails on **every** branch, including `main` (`f0b20ab`) and every PR branch. It is a Cloudflare-side build, not the GitHub workflow above, and it fails identically on unmodified commits. Do not treat it as a regression from your change.
- `npm run cf:build --workspace=apps/web` succeeds locally, so the failure is in the Cloudflare build environment (secrets/account), not in the source.
- `Validate and deploy MH Fashion` on `main` also fails for the missing-secrets reason described above.
- The session `GITHUB_TOKEN` is **read-only** on this repo (`Resource not accessible by integration`): push, PR edits, and comments all return 403. Ask the owner for a PAT with `contents: write` when a push is required; it works for `git push` but not for PR body edits or comments unless it also has `pull_requests: write`.

## The print canvas element
- `<canvas aria-label="Blank print canvas">` is a **layout box**, not a bitmap: the artwork paints in the SVG layers above it and nothing calls `getContext`. Its backing store is `PRINT_CANVAS_BACKING_SPEC` (900x1080 = 972k px) because a real 4500x5400 store is 24.3 M px (~97 MB) and older iOS refuses a canvas above 16.7 M px. The print size lives in `PRINT_CANVAS_SPEC` and the `data-canvas-*` attributes, so keep those when changing the display size. Verified: backing 900x1080, attributes 4500/5400/300, on-screen box unchanged.

## Nyein pieces and the guide catalogue
- Nyein boxes are `NyeinPieceCard`, never `ProductCard`: the owner wants Buy and Add to Cart on every box. The card
  adds through `useCart()`, takes the price from `formatRangeKs`, and never links to `/create`. `lib/nyein-pieces.ts`
  supplies eight `isCustomizable: "none"` pieces until the catalogue has Nyein rows; then the catalogue wins and the
  card links to `/products/<slug>`.
- `getGuideCatalog` falls back to `GUIDE_STARTER_CATALOG` when the live `guide_posts` table returns no published
  rows. A live-but-empty table used to blank the Guide page, which the owner reported as "only the size guide exists".
  A published live post still replaces the handbook. Any live failure (error code of any kind, unusable client) also
  serves the handbook; `select("*")` is used on purpose because naming a column a drifted production table lacks
  failed the whole listing and 500'd every article page.
- Live posts and the handbook are **merged**, not either/or: live posts keep their place (and win on a slug
  collision), and every handbook slug the live table does not answer is appended. The production table is an old
  seed with no size guide or editor guide, and still carries a retired planned-editor-flow post; the merge keeps the
  shipped guides visible until someone republishes the rows.

## Footer blocks are page content
- The owner lists the footer blocks (FB/IG/TikTok/YT, SHOP, HELP, LEGAL, NEWSLETTER, MYANMAR PAYMENT, DOWNLOAD OUR
  APP, INTERNATIONAL PAYMENT) as things the page must show, so `Footer` renders at every width — do not put
  `hidden md:block` back on it. A phone shows the footer above the fixed `MobileBottomNav`; keep
  `pb-[calc(4.5rem+env(safe-area-inset-bottom))]` (with `md:pb-6`) so the last row stays tappable.
- The labels live in `apps/web/src/lib/i18n.tsx` (`nav.*`, `footer.*`); they already read Contact Form, Shipping
- **The full `Footer` is the home page's alone** (owner's rule, Plan 2026-11-12). Every other screen ends with the
  compact `CopyrightBar` from `apps/web/src/app/layout.tsx`, which is a `<footer>` too — so count "MYANMAR PAYMENT"
  in the rendered text, not `<footer>` tags, when you check. Two passes put the full footer on `/nyein` and then on
  every shopper page; both were reverted. `tests/nyein-page.test.cjs` fails if any file other than
  `apps/web/src/app/page.tsx` mounts it.
  Info and Returns & Exchanges, matching the owner's list.

## The brush shelf: one definition, an admin view (owner changed 2026-12-08)
- `/admin/brushes` now exists as a sidebar section (owner, 2026-12-08, alongside Fonts and Pattern), but it is a
  **view**: `AdminBrushes.tsx` renders `EDITOR_BRUSH_PRESETS` from `apps/web/src/lib/editor-layers.ts` and lists
  the hosted textures from `/api/assets/brushes`. It keeps no preset of its own — `tests/brush-home.test.cjs`
  fails if the screen hard-codes a brush size.
- The Brush box in `EditorAdjustmentsPanel.tsx` (Tip, Size, Opacity, Softness, Feather, Spacing, Flow, Smoothing,
  jitter, Angle, blend) is still where a brush is used and edited.
- The 2026-11-21 instruction ("brushes live behind the editor, no admin module") is superseded by this one; do
  not cite it to delete the route.

## Pen end shapes (`apps/web/src/lib/editor-layers.ts`)
- `EditorPenSettings.ends` (`none | arrow | circle | square | bar`) is stored on each drawn path as `EditorShapePath.ends`,
  and `editorPenEndMarkers(path)` is the only source of marker geometry — the preview paints from it.
- Markers face away from the path: the start marker points back along the first segment, the end marker forward along
  the last. A closed path has no ends, so it draws none.

## Text Free Transform box (`apps/web/src/lib/editor-layers.ts`)
- `editorTextBounds` / `editorTextCanvasBounds` must contain everything the layer paints, not just the glyph ink. `editorTextPaintPadding(text)` returns how far each painted effect (outline stroke, shadow/echo offset, glow, extrusion) and the strike-through/cut/oblique decoration reaches past the ink; the bounds grow by it on all four sides.
- `editorTextEffects(text)` resolves the painted effect list (explicit `effects`, else the legacy `textEffect` preset) for both the renderer and the bounds — keep them sharing it, or the box and the paint drift apart again.
- `editorTextDecoration(text)` is the same contract for decorations: it returns the painted line/rect geometry in absolute layer units and **both** `EditorLayerPreview` and the padding read it. Never re-derive a decoration's extent from a `fontSize` multiple — a decoration is laid out from the anchor, not the ink edge, so a guessed multiple overshot the real rule by ~50 px a side.
- Verified by frame differencing (hide the text group, diff the two screenshots) in real Chromium at 1440x900 and 390x844 touch: plain, multi-line, arch/wave/circle presets, all five effects, line/cut/oblique decorations, scaled, rotated, and dragged-outside-canvas states all leave ≤1.1 px of ink outside the box (sub-pixel antialiasing).

## Text typing downward
- Typing goes into a `foreignObject` textarea whose line box is aligned to the drawn SVG baseline; its height is `lines * lineHeight + 4` so it grows with every line instead of scrolling the caret out of view. Verified to 42 lines.
- Re-entering an existing text layer with the Text tool focuses the textarea with the caret at the **end** (`selectionStart === value.length`), so Enter appends a line below the last glyph. `commitEditingText` switches the tool back to `move`, so re-entry needs the Text tool picked again.
- Typing is verified end to end with CDP: `Input.insertText` for text and `Input.dispatchKeyEvent` with `text: "\r"` for Enter (a keyDown without `text` does not insert a newline).
- Beware pixel probes that scan for "dark" or "lime" pixels: the docked sidebars (uniform `#0c0c0c`) and the t-shirt mockup both produce large false positives. Hide `[data-dock-side]` elements, or diff a frame with the layer hidden.

## Header Bar 2 vocabulary (`apps/web/src/lib/editor-attributes.ts`)
- That module is the single source for every list the editor header offers: print method, fabric, knit,
  MH cuttings, GSM, size and colours (`{ value, label, hex }`, `COLOR_LABELS` for the price book).
  `TSHIRT_POST_ATTRIBUTES` in `lib/admin-demo-data.ts` is built from it, so the header and the admin pricing
  table cannot drift apart. Do not add a private `SIZE_OPTIONS` / `COLOR_OPTIONS` / `GSM_OPTIONS` copy in
  `EditorHeaderBar2.tsx`; `tests/canvas-shell.test.cjs` fails on one.
- The price tables (`EDITOR_SIZE_PRICE_KS`, `EDITOR_GSM_PRICE_KS`) must key exactly the offered options —
  `tests/editor-attributes.test.cjs` asserts both directions.
- `tests/helpers/load-ts-module.cjs` resolves `@/lib/...` imports and loads sibling TS files recursively, so
  a lib that imports another lib (admin-demo-data → editor-attributes, editor-path-boolean → editor-layers)
  loads in tests without extra wiring.

## Download my design (`lib/design-export.ts`, `EditorDesignExport.tsx`)
- The export is cut from the editor's own renderer: `EditorDesignExport` mounts a hidden `<svg>` with
  `EditorArtworkLayers` inside `[data-editor-export-artwork]`, and `serializeArtworkSvg` copies that group.
  Do not build a second string renderer — the transform box, guides and handles must never reach the file.
- Sizes come from `PRINT_CANVAS_SPEC` (4500 × 5400 px at 300 dpi), so the SVG is `38.1cm × 45.72cm` with
  `viewBox="0 0 1000 1200"` and the PNG is rasterised at `exportPixelSize()` = 4500 × 5400.
  `pixelsToCentimetres()` is the reverse the press sheet relies on; keep them in one module.
- PNG text rasterises with **system** fonts (an SVG inside `<img>` cannot use the page's webfonts). The app
  loads no webfont today, so this is exact; if one is added, inline it into the export or the PNG text falls
  back to Arial/DejaVu.
- Verified with CDP + `Browser.setDownloadBehavior`: parse the PNG IHDR for 4500 × 5400, and scan the alpha
  channel to confirm the ink bbox matches where the layer sits on the canvas (a blank PNG would pass a
  size-only check).

## One shop clock: `Asia/Yangon`
- Timestamps are stored as UTC ISO strings and **displayed in Myanmar time**. `adminDayKey`,
  `formatAdminDate`, `formatAdminDateTime`, `adminDayLabel` and `revenueByDay` in
  `lib/admin-demo-data.ts` all pin `YANGON_TIME_ZONE`; never re-derive a day from
  `getFullYear()/getMonth()/getDate()` or a bare `toLocaleDateString` — that files an order by the
  device's day, which differs from the server render and from a phone that travelled.
- Date **inputs** work in Yangon days too: `adDraftFrom`/`adFromDraft` (`lib/admin-ads.ts`) and
  `promotionDraftFrom`/`promotionFromDraft` (`lib/admin-demo-data.ts`) write `${day}T00:00:00+06:30`
  and read back with `adminDayKey`. A stored instant shown through `.slice(0, 10)` reads the UTC day
  and is wrong for anything after 18:00 UTC.
- `tests/admin-orders.test.cjs` re-runs the formatters with `process.env.TZ` set to UTC, Los Angeles
  and Tokyo; keep that guard when touching the date helpers.

## Reprint record (`lib/order-print.ts`, `AdminOrders.tsx`)
- `AdminOrder.reprints` holds one entry per run of the press sheet (`{ at, by }`, last
  `MAX_ORDER_REPRINTS` = 20). `recordOrderReprint` is pure; the drawer records the run **before**
  opening the sheet, so the sheet prints the run it belongs to ("First print" / "Reprint 2 · … by X").
- The drawer's print button switches to "Reprint sheet" once a run exists and shows
  `Press sheet: 2× · 21 Nov, 14:30`.

## Printable documents on a phone
- `buildOrderPrintSheetHtml` / `buildOrderInvoiceHtml` carry `<meta name="viewport" ...>` plus a
  `@media (max-width: 640px)` block that stacks `.grid`, `.line` and the receipt header; without the
  meta a phone lays the sheet out at 980 px and the tables are unreadable. Keep `@media print` hiding
  `.printbar`.
- `openOrderPrintSheet` / `openOrderInvoice` return `"opened" | "downloaded"`: when `window.open`
  returns null (iOS blocks a popup that is not the first thing a tap does) the HTML is saved as a
  file instead of the click doing nothing. Verified at 390 × 844 touch with CDP
  (`scrollWidth === innerWidth`) and with `window.open = () => null` to force the download.

## Rate limiting (`lib/rate-limit.ts`)
- Module memory is the default store and is per isolate. `useRateLimitStore(kvRateLimitStore(kv))`
  switches to a Cloudflare KV counter that survives an isolate replacement; `enforceRateLimit` is
  async, so every route must `await` it before it reads the body.

## Checkout form (`apps/web/src/components/CheckoutClient.tsx`)
- `submit()` validates the whole draft (`validateCheckout`) **before** the terms gate, so an empty form
  lists every missing field plus "Accept the terms to place the order." in one pass. Short-circuiting on
  the terms checkbox made the customer tick it only to discover the name, phone and address were blank.
- `tests/storefront-e2e.cjs` asserts the six issues on an empty form before it fills the form, then
  keeps the full cart -> order -> account path.

## Asset service core (`apps/web/src/lib/asset-store.ts`, `asset-catalogue.ts`)
- The browser never lists R2 itself: a Worker reads the bucket through `AssetStore` and serves one JSON
  snapshot per kind. `createMemoryAssetStore` is the test implementation (it takes `pageSize`, so a
  listing that forgets to follow `cursor` fails in tests).
- `isSafeAssetKey` is the single gate: allow-listed prefix, no scheme, no leading slash, no `..` segment,
  no backslash, no `//`, no trailing slash, at most 512 characters. The memory store asserts it on
  `get`/`put`/`delete`, and the builders report an unsafe key in `issues` instead of using it.
- Fonts go through `parseEditorFontManifest`, so the bucket, the picker and the check script share one
  definition of a usable font. Every other kind uses `meta.json` with `slug`, `name` and optional `files`.
- A folder with files but no `meta.json` is reported once as `"meta.json is missing"`; a key that is
  already unsafe does not also mark its folder incomplete.
- `writeAssetCatalogue` compares everything except `generatedAt`, so a quiet folder is not rewritten
  (and the object's cache is not churned).

## Asset routes (`apps/web/src/lib/asset-routes.ts`, `asset-store-r2.ts`)
- `catalogueResponse` / `mockupResponse` return `{ status, headers, body }`, so the Next route stays a
  thin adapter and the cache contract is tested without a server.
- `Cache-Control: public, max-age=60, stale-while-revalidate=600` and an FNV-1a `ETag` over the body;
  `If-None-Match` accepts a weak (`W/`) value, a list and `*`. A 304 carries the same headers and no body.
- Fonts answer `{ fonts, skipped }` (what `parseEditorFontManifest` takes); other kinds answer the
  catalogue itself; `mockups/<slug>` answers `{ slug, files }`, `404 no_mockups`, `400 invalid_slug`.
- `resolveAssetStore()` reads the `MH_FASHION_ASSETS` binding via `getCloudflareContext({ async: true })`
  and returns `null` outside Workers. A null store answers 200 with an empty catalogue whose issue says
  the bucket is not bound — never a 5xx, so the editor falls back to its system fonts.
- The editor still reads the public manifest URL. Do not point it at `/api/assets/fonts` until
  `wrangler.jsonc` has the binding, or production loses the fonts it loads today.

## Asset rebuild and the font check script
- `rebuildAssetCatalogues(store, now, log)` (`lib/asset-catalogue-rebuild.ts`) is the one pass a cron
  trigger, an admin rescan and a test share; it writes only changed snapshots and logs one line per kind.
- `scripts/check-font-manifest.cjs` now loads `asset-store`/`asset-catalogue` through
  `tests/helpers/load-ts-module.cjs` and builds the same catalogue the Worker would, so a local check and
  production agree. It keeps two modes: `fonts/<slug>/meta.json` (builder rules, strict file existence)
  and the legacy single `manifest.json` (old audit, plus a note that the service wants `meta.json`).
- The script exits 1 on any issue and 0 otherwise; large files stay a warning, as before.

## Brush management (`apps/web/src/components/admin/AdminBrushes.tsx`, `lib/admin-brushes.ts`)
- A brush id is its bucket folder (`brushes/<id>/texture.png`) and cannot change after creation, so the
  drawer disables the id field while editing. `validateBrushDraft` reports every problem in one pass.
- `normalizeBrushes` in `admin-demo-data.ts` (not in `admin-brushes.ts`, which imports the types) repairs a
  saved list on read: a bad id, an empty name or a duplicate is dropped, and out-of-range numbers clamp.
- Button labels use the brush **name** (`Remove Ink · round`), not the id — a CDP probe that clicks
  `Remove ink-round` silently does nothing.

## Print method rules (`apps/web/src/lib/print-quality.ts`)
- `checkDesignQuality(design, method)` takes the order line's `printMethod` through `printMethodOf`;
  without a method it runs only the plain checks, so old orders and unknown methods never gain warnings.
- `PRINT_METHOD_RULES` is the one place the tolerances live: DTF 0.1 cm edge margin and white ink yes,
  Sublimation 0.3 cm and white ink no. They are starting defaults, not measured press limits.
- A layer inside the print area but inside the margin is `edge-too-tight` (warning); a layer past the
  edge stays `outside-print-area` (error) and never reports both.
- Layer positions are artwork units: at `unitsPerCm = 10`, `x: 2` is 2 mm from the edge, not 2 cm.

## CSV export (`apps/web/src/lib/admin-csv.ts`)
- Every text cell is neutralised against spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR get
  a leading apostrophe), because the orders export carries customer-typed names, emails and item names.
  A plain number (`-5`) and a phone number (`+95 9 …`) are left readable on purpose.
- Cells containing `"`, `,`, CR/LF or `'` are quoted and inner quotes doubled. `downloadCsv` writes a
  UTF-8 BOM first (Excel needs it for Myanmar text); `Blob.text()` strips that BOM, so a test must check
  the bytes, not the string.

## Pinch to zoom (`apps/web/src/lib/editor-pinch.ts`)
- The workspace is drawn `translate(pan) scale(zoom)` about a transform origin that is **top centre on
  a phone** (`origin-top`) and centre on a desktop. A local point L lands at
  `E + O + pan + (L - O) * zoom`, so any pan term that ignores the origin drifts by `O * Δzoom`.
- `pinchView(start, fingers)` keeps the local point that was under the gesture's **start** midpoint
  under the current midpoint: `pan = pan0 + (F1 - F0) + anchor0 * (1 - z1/z0) + O * (z1 - z0)`. Drop
  the `(F1 - F0)` term and a two-finger drag stops panning; drop the `O` term and the box slides
  sideways (146 px on a 390-wide phone at 2×).
- Zoom is clamped to `EDITOR_ZOOM_MIN` 0.25 / `EDITOR_ZOOM_MAX` 3, the same bounds as the + / - buttons.
- The listeners are bound once in the wheel effect, so they read `zoomRef`/`panRef`; a stale closure
  makes every gesture start from the initial view.
- `touchstart` is passive (one finger must still scroll and draw) and `touchmove` calls
  `preventDefault` only while a pinch is live. The handler bails when `panStartRef`,
  `activeNodeDragRef`, `activeArtworkStrokeRef` or `activeShapeDragRef` is set, so a second finger
  never hijacks a drag.

## Photo resolution (press + editor)
- `layerPhotoPpi` (`lib/print-quality.ts`) = the photo's own pixels over the inches the layer covers,
  lower axis winning, `scale` applied. `null` when the layer has no `pixelWidth`/`pixelHeight`, so
  vector layers stay silent.
- The layer model (`AdminDesignLayer`) now carries `pixelWidth`/`pixelHeight`. The editor records them
  at import as `sourceWidth`/`sourceHeight` (`EditorImageContent`), and the disabled Save box means
  nothing copies them into an order yet — a future save path must do that.
- Floors: `PRINT_METHOD_RULES.minPhotoPpi` (DTF 150, sublimation 200); an order with no method is
  checked at `DEFAULT_MIN_PHOTO_PPI` (the DTF floor) rather than skipped.
- The editor's own readout is `editor-image-ppi.ts` (300 dpi reference, 4.5 print px per artwork unit,
  thresholds 150/100). Keep the two in step: the editor reports, the press sheet warns.

## Guide posts → products (`apps/web/src/lib/guide-products.ts`)
- A guide post's links live in `guide_posts.product_links` (jsonb) and are normalised on read by
  `normalizeGuideProductLinks`, so a hand-edited row cannot break a page: strings are accepted as bare
  slugs, blanks/malformed entries are dropped, a slug that is really a path is refused, a repeat keeps the
  first note, and the list stops at `GUIDE_PRODUCT_LIMIT` (6).
- `GuidePost.productLinks` is required (empty array), not optional — the starter catalogue declares
  `productLinks: []` on every post.
- The post page fetches **all** of a post's products with `getProductsBySlugs` (one `.in()` query) and
  resolves them through `resolveGuideProductLinks` with an injected lookup, so a slug the catalogue no
  longer holds is dropped instead of rendered as a dead card. Do not call the lookup per slug.
- `GuideShopLook` returns `null` for an empty list; that is what keeps existing articles unchanged.
- The admin's Guide posts tab is read-only (the starter catalogue / Supabase is the source), so the links
  are shown, not edited. Editing waits for the Nyein brief, as do style/colour/design variants.

## Crash log (`apps/web/src/lib/error-log.ts`, `app/error.tsx`, `app/global-error.tsx`, `components/CrashReporter.tsx`)
- Nothing is uploaded: there is no endpoint. The log is per-device, under `mh-fashion-client-error-log`
  (newest 25, message cut to 300 chars, stack to 1200), and the admin reads it in Settings.
- `recordClientError` collapses an identical `message + path` into one row whose `at` moves forward, so a
  render loop cannot fill the log. `path` is what separates two crashes with the same message.
- Every function tolerates storage that is missing, disabled or full — reaching for `window.localStorage`
  can throw on *access*, so `resolveStorage` guards it and `recordClientError` returns what was actually
  stored (an empty array when the write failed).
- `global-error.tsx` replaces the root layout, so it renders its own `<html>`/`<body>` and uses inline
  styles: Tailwind is not guaranteed to be loaded on that path.
- `CrashReporter` listens to `error` only (not `unhandledrejection`, which fires for every aborted fetch)
  and filters `Script error.` (cross-origin) and `ResizeObserver loop` (the browser's own warning).
- The admin table reads through `useSyncExternalStore` with a snapshot cached against the stored string;
  an effect that called `setState` was both lint-flagged and stale across tabs.
- Testing: seed or inspect `localStorage['mh-fashion-client-error-log']` directly. The admin workspace is
  desktop-first on a phone (`/admin` widens the layout viewport on every page, e.g. its `min-w-[460px]`
  tables), so measure the crash card against the row bounds rather than the window.

## Order barcode (`apps/web/src/lib/order-barcode.ts`)
- Code 128B, hand-rolled: the table holds the published widths, **six numbers per symbol** (bar, space, bar,
  space, bar, space = 11 modules) and **seven for the stop** (13 modules). Every entry sums to 11, which is
  the cheapest way to catch a typo in the table.
- Checksum: `sum(code * index)` with the start symbol weighted by 1, mod 103. `MH2001` → 14.
- The bars are one `<path>` with `shape-rendering="crispEdges"`; a blurred edge reads as a second bar to a
  laser. The quiet zone defaults to 10 modules a side.
- `orderBarcodeValue` strips the display `#` (`#MH1086` → `MH1086`), because a scanned id is typed into a
  search box or a spreadsheet.
- Anything outside printable ASCII throws — Code 128B has no value for `é` or a newline, and silently
  dropping the character would print a barcode that scans as a *different* order.
- The QR stays next to it: the QR opens the order on a phone, the bars go to the scanner at the bench.
- Verified by decoding the generated widths back through the same table, and in Chromium against the real
  press sheet (28 runs for `MH1086`, first bar at x=20 with moduleWidth 2 and quietZone 10).

## PWA (`apps/web/src/app/manifest.ts`, `public/sw.js`, `components/PwaInstall.tsx`)
- Icons are generated PNGs (dark tile, lime "MH"), not SVG: Chrome's install check wants a 192 and a 512,
  and Android crops a separate `maskable` tile. Regenerate with the same bar geometry if the brand changes.
- The service worker is a plain `public/sw.js` (no bundling). **Its fetch handler is the contract:**
  `GET` only, same-origin only, no range requests; `/admin`, `/create`, `/api`, `/auth`, `/checkout`,
  `/account` are never written to a cache. Those navigations still get the offline page on failure, so the
  customer never sees the browser's error screen, but they are never answered *from* the cache.
- Navigations are network-first (cache the HTML on success) and fall back to `/offline`; `offlineResponse()`
  returns a self-contained inline HTML page if that cache entry is missing — returning `undefined` from
  `respondWith` is what puts Chrome's "This page couldn't load" in front of the customer.
- `app/offline/page.tsx` deliberately has **no Header/dock/icons**: their client chunks may not be cached,
  and a missing chunk turns the page into an error screen. Keep it plain markup.
- `VERSION` in `sw.js` names the caches and is what throws old ones away on activate; bump it when a
  cached asset must not survive an update (the offline page did, so it went v1 → v3).
- Testing offline needs a *real* outage: `Network.emulateNetworkConditions({offline:true})` does not block
  the worker's own fetches, and Chrome's HTTP cache will happily serve the page anyway. Stop the server,
  and set `Network.setCacheDisabled(true)` so only the SW cache can answer.

## Print rules: margins and thin lines (`apps/web/src/lib/print-quality.ts`)
- `PRINT_METHOD_RULES` is one table per method: `edgeMarginCm`, `printsWhiteInk`, `minStrokeMm`
  (DTF 0.2 mm, Sublimation 0.3 mm). These are the shop's starting defaults pending the press's tolerances.
- `AdminDesignLayer.strokeWidth` is in **artwork units**; `strokePrintMm(width, unitsPerCm, scale)` converts
  it, and `layerStrokeMm` reads a layer. A layer with no stroke (or 0) is never judged, and the rule needs a
  known print method — an order without one keeps the plain checks.
- The editor's live readout uses a **different** scale: `editorStrokePrintMm` (in `editor-image-ppi.ts`)
  converts artwork units → print px (`PRINT_PX_PER_UNIT` 4.5) → mm at `PRINT_DPI` 300. Using `unitsPerCm`
  there gives a number ~26x too large.
- The panel takes the **smaller** of the layer's x/y scale, because a line thins on the short axis, and it
  warns against `STRICTEST_MIN_STROKE_MM` (0.3) until the editor knows the run.
- Scaling down is how a hairline reaches the press: 18 units is 6.9 mm at 1x and 0.34 mm at 0.05x.

## Contact inbox (`apps/web/src/lib/contact-messages.ts`, `components/admin/AdminMessages.tsx`)
- `/contact` records a message in `AdminDemoData.contactMessages`; the form shows the reference and says it
  is with the shop. The mailto button is still there, but it is no longer the only path.
- Validation lives in `contactDraftIssues` and the form and the store both use it: a refused message writes
  nothing (`submitContactMessage` returns the same object). A **claim** without a design reference is
  refused, because the takedown cannot be actioned without it.
- References come from the highest existing `#MSG-n`, so a deleted message never lets a number be reused.
- `setContactStatus` only moves forward: opening marks read, answered is final, and an answered message
  never falls back to new.
- Admin → Messages (`messages` module id) shows unread/claims/answered counts and a reply mailto with the
  reference in the subject. A claim points at Designs → take down.
- This is a browser-local record, not delivery. Real email needs §12.1.

## Size charts (`apps/web/src/lib/size-chart.ts`, `components/ProductSizeChart.tsx`)
- Stored in **centimetres**, keyed by the product's own size label, snapped to 0.5 cm; inches are derived
  for display. A blank cell clears that measure and an emptied size disappears, so "no chart" and "0 cm"
  never look alike.
- Nothing is seeded. `sizeChartIsEmpty` drives the "not published yet" panel — do not fill in a
  placeholder chart, a wrong chest measurement is a returned garment.
- The admin drawer always renders all four measure columns; only the public table drops columns
  (`sizeChartMeasures`). Collapsing the editor columns mid-typing makes the next input vanish.
- `/size-guide` renders `SizeChartLibrary` (works today, reads the admin store). The product page's Size
  tab reads the chart by **product id**, but storefront ids come from Supabase while the chart lives in the
  browser-local admin store, so that panel says "not published" until P0-1 gives both the same ids.

## Stock and sales (`apps/web/src/lib/stock-movement.ts`)
- The owner's decision (2026-11-21) is that stock is **blank-garment stock** and does not cap sales, so
  a sale leaves it alone. `settings.deductStockOnSale` ships **false** and `syncStockWithStage` returns the
  data untouched when it is off — do not "fix" that by defaulting it on.
- When it is on, `consumeStock` stamps `stockConsumedAt` + `stockTaken` on the order and `restoreStock` clears
  the stamp, so a replayed payment cannot take twice and a re-payment after a refund takes again. Stock is
  clamped at 0 and the gap is recorded in `stockShortfall` ("restock before printing"), never hidden.
- `applyPaymentStatus` (checkout), the admin drawer's advance/cancel and the approved-refund path all call
  `syncStockWithStage`, so no path can move the stage without the rule seeing it.
- Seeded orders do not consume stock (they were seeded, not sold), so a fresh demo store keeps the seed
  quantities even with the switch on.

## Customer points (`apps/web/src/lib/loyalty-ledger.ts`)
- `data.loyalty` is the **economy** (daily grant, expiry, per-piece rate, tiers, milestones); `data.loyaltyLedger`
  is the shopper's events. Never store a running total — expiry, refunds and corrections need the entries.
- The daily grant is keyed to the **Yangon** day (`loyaltyDayKey`), not UTC, or a shopper in Yangon gets it twice.
- `awardPurchase` is idempotent per `orderId`; `applyPaymentStatus` in `lib/checkout.ts` awards on a paid
  status and reverses on a refunded one, so checkout, webhook and the admin refund cannot disagree.
- The account page reads the clock in an effect (`now` state) so the server render and the first client
  render agree; the ledger is empty on both, so the points read 0 until the browser has the store. Use an
  epoch fallback for `pointsBalance`, never `new Date()` during render.
- The section button is labelled from i18n: the points tab is **"AI Points"** (badge shows the balance), and
  orders is **"Order History"**.

## Refund requests (`apps/web/src/lib/order-refunds.ts`)
- The customer asks from Account → **Order History** (the tab label comes from i18n `account.orders`, so a
  probe must match "Order History", not "My Orders"), on the order card itself; the admin answers in the
  order drawer (`data-order-refunds`).
- `REFUND_REASONS` must stay equal to what `/returns` publishes — misprint, wrong colour/size we sent,
  damaged, never arrived — and must never gain "change of mind".
- `refundBlocker` gates the ask: unpaid, cancelled and refunded orders explain why, and one open request at
  a time. `decideRefund` requires a reply to decline and sets `stage: "Refunded"` on approval, which is the
  stage every revenue figure already excludes.
- Requests live on `AdminOrder.refundRequests` and are repaired on read by `normalizeRefundRequests`.

## Attribute cascade (`apps/web/src/lib/attribute-rules.ts`)
- Rules are `{ target, source, value, allowed }`, stored in `data.attributeCascade`, seeded with the four
  documented §4.1 rules. `cascadeAllows`/`cascadeOptions` narrow a list; `isValidCombination` and
  `combinationsFor` take the rules, so the pricing grid cannot disagree with Attribute Management.
- The chain's column order does **not** decide what narrows what — the rules do. Validation only checks
  that both keys exist, the values are real options, and `allowed` is non-empty.
- An empty rule list is a deliberate "nothing is narrowed"; only a **missing** field means an old draft
  and reads as the defaults (`cascadeRules` uses `??`, not `?.length`).
- `setCascadeAllowed` refuses a change that hides every value or orphans a price row, and removes the rule
  entirely when every value is offered again, so the stored list stays minimal.
- The seeded chain order is `size, material, knit, fit, color, …` with `print` **disabled**, so a UI that
  walked adjacent chain entries would show no print → material rule. Build the matrices from the rules'
  own (source, target) pairs.

## Flip lives in the Adjustments panel (`EditorAdjustmentsPanel.tsx`)
- Owner decision 2026-11-22: Flip is not in the Tools bar. The two buttons sit at the top of the panel's
  **Appearance** section and keep the `Flip horizontal` / `Flip vertical` labels the tests find them by;
  they are disabled while the layer is locked, matching the guard in `flipSelectedLayers`.
- `EditorCanvas` passes `onFlip={flipSelectedLayers}` to the panel, not to the tools bar; the bar no longer
  has `canFlip`/`onFlip` props.
- To reach the buttons in a browser probe: "Expand Layers panel" → "Open Adjustments panel" → the
  "Appearance" section header. Clicking Flip sets the tools-bar status line ("Flipped horizontally"), which
  is the cheapest end-to-end proof; an empty layer returns early, so the status stays empty.

## Asset issues route (`app/api/assets/issues/route.ts`)
- The static `issues` segment wins over `[kind]`, so `/api/assets/issues` is not read as a kind; a kind
  named "issues" would be shadowed (no such kind exists).
- The report is built only from the snapshots the rebuild wrote — never from the bucket directly — and
  carries no timestamp of its own so an unchanged bucket can answer 304.
- `tests/asset-routes.test.cjs` covers the report, the "no snapshot" and "no bucket" wording, and the
  304/changed-etag pair.

## Admin library screens: Designs, Fonts, Brush, Pattern (owner, 2026-12-08)
- Inventory was removed from this group's sidebar (see "Super Admin workspace"); stock is edited on the
  price row instead.
- `ADMIN_NAV` (and `ADMIN_MODULES`, which must stay identical) reads Dashboard, Orders, **Designs**,
  Products, **Options & Prices**, Photos, Posts, Ads, **Fonts**, **Brush**, **Pattern**, Settlements, …
- Designs (`AdminDesigns.tsx`) is an **upload form**, not just a list (owner, 2026-12-08): the SVG is read by
  `readDesignSvg` into a `data:image/svg+xml;utf8,` URL (the posts module's shape, because R2 is not
  provisioned), then the owner ticks the **product types** it prints on (`data.productTypes`, grouped by
  `ADMIN_BRANDS`), adds tags and a press note, and saves through `upsertDesign`. It is the old post upload
  with the parts that module could not answer — several types per design, searchable tags, a press note, and
  the priced variants the type already holds. A card shows `designUsage`: N products · M priced variants.
- **There is no Take down action on the screen** (owner, 2026-12-08: "Take down ကို မထည့်ပါဘူး"). No claim
  button, no claim drawer, no takedown log card. Hide (`setDesignStatus(..., "Hidden")`) is what takes a
  design out of the shop, and Delete (two-step, `deleteDesignById`) removes the artwork. `recordDesignTakedown`
  and `data.designTakedowns` still exist in the library and are unit-tested — Plan §8.1 is unchanged — but no
  screen surfaces them; do not re-add the button without the owner.
- `AdminDesign` carries `svg`, `productTypes`, `tags`, `notes`, `updatedAt`. `normalizeDesign` repairs a
  stored row on read (an old design with no type takes the type of the product it names), so a store saved
  before the form still opens. Do not drop those fields back to name/author/product only.
- Fonts, Brush and Pattern are catalogue views, not upload forms: they read `/api/assets/<kind>` through
  `lib/admin-asset-library.ts` and always render the built-in shelf (`EDITOR_SYSTEM_FONTS`,
  `EDITOR_BRUSH_PRESETS`, `MH_PATTERN_LIBRARY`) beside it, so a shop with no bucket bound still shows what
  the editor offers. Each screen says the key shape (`fonts/<slug>/meta.json`, `brushes/<slug>/texture.png`,
  `patterns/<slug>/pattern.svg`) instead of pretending there is nothing to upload.
- The fonts route reports a dropped manifest entry as `{ slug, reason }`, not as a string: `readAssetLibrary`
  normalises both shapes. Rendering the object straight into JSX is React error #31 (the page dies).

## Options & Prices: a line, a product icon, then its tables
- The screen is three steps down one page: **brand tabs** (`ADMIN_BRANDS`: MH Fashion, Nyein) → an
  **icon strip** of that line's products → the chosen product's **size tables**. "What this product sells"
  sits below the tables, because the tables are the answer and the attributes are the detail.
- The strip is the shop's category row in admin clothes: a 44 px circle (`PRODUCT_ICONS[productArtKind(
  entry.category, entry.name)]`) over the product's name and size count, the chosen one filled with the
  accent. It reads `data.products`, so anything created in Products (a type seeds its first product through
  `productForType`) appears with no second list to maintain.
- A product belongs to the line of its **type** (`productBrand(entry, types)`), not a field of its own; a
  product with no type record stays on MH Fashion. Switching line opens that line's first product; a line
  with no product shows `data-options-empty` and no tables instead of borrowing another line's.
- `productArtKind` tests garment words **before** "football": a "Football Jersey" is a jersey, not a ball.
- Markers: `data-options-brand`, `data-options-brand-row`, `data-options-product` (the strip),
  `data-options-product-item`, `data-options-empty`, `data-options-summary`, `data-price-size-table`.
- **A row is edited in place.** Every spec cell is a `<select>` (`data-options-row-option="<key>:<column>"`)
  whose first option is `Any` — the row's "size base price" state — so Print Method, Fabric Type, Knit
  Structure, MH Cuttings, GSM and Color can be changed on a row that is already on sale, next to Price (Ks),
  Price (USD), Stock, Open and Delete. `updateSizeRowOption` re-keys the row (the key is the combination),
  bumps its version, keeps its price/stock/switch and appends a `priceHistory` entry; it refuses a value the
  column does not offer, a combination `isValidCombination` rejects, and a combination another row of the
  same size already holds — all three write nothing. The screen moves a typed price draft to the new key, so
  editing a cell does not discard a price that was not saved yet.

## Options & Prices: one table per size (`apps/web/src/lib/price-size-tables.ts`)
- `/admin/pricing` renders a table per size for the chosen product (`data-price-size-table="S"`), titled
  `S size` … via `sizeTableTitle`. The columns follow the product's **spec preset** order — Print Method,
  Fabric Type, Knit Structure, MH Cuttings, GSM, Color — not the attribute chain's order.
- A table row is a **stored** price row, not an entry in the cartesian product: `addSizeRow` writes one,
  `deleteSizeRow` removes it, `setSizeRowsAvailability` opens/closes it (or every row of a size), and a
  deleted combination never comes back. Markers: `data-price-size-add`, `data-price-add-confirm`,
  `data-price-add-panel`, `data-price-size-toggle`, `data-price-row-toggle`, `data-price-row-delete`.
- **Save through `saveSizeRowPrices`.** `saveVariantChanges` keys rows on the product's pricing attributes,
  which for a seeded T-shirt are the size alone, so two spec rows of one size share a key there and the
  first save rewrites the base row into the spec row. The screen saves per row, matched on the table's own
  columns plus the size, and recomputes the product's cheapest open price.
- `SPEC_PRESETS.tshirt` names the six spec attributes (so the tables know their columns) while the **seed**
  still starts a T-shirt priced by size — `pricingAttributes` in the seed forces `["size"]` for the tshirt
  preset. A seeded row shows `Any` in the spec columns: it is the size's base price. A full cartesian seed
  would be hundreds of unpriced rows, and `productTypeStats` would count them.
- The shop follows the tables: `availableOptionValues` / `filterOptionGroups` (`lib/variant-price.ts`) keep
  an option value only while a sellable variant carries it; `ProductDetailClient` filters its boxes with
  them. Nothing sellable means no filtering, so an unpriced catalogue still shows its options.

## A product card always shows a garment (`components/ProductCard3D.tsx`)
- `ProductArtwork` is the card's **base layer** and the 3D snapshot is an `<img>` overlay (`absolute inset-0
  object-contain`) with `onError` dropping it. Never go back to a branch that paints a blank backdrop while
  the first frame renders: a browser without WebGL, or the moment before the snapshot, then shows an empty
  grey box — the owner's live shop looked like that.
- A **tee** wears the T-shirt model and a **phone cover** wears the case model (`editorProduct` in
  `ProductCard3D`); a cup, tote or cap keeps its own drawn garment, because the tee GLB is a tee and dressing
  a mug in one is a lie.
- `garmentCoverage` judges the **painted box**, not the pixel count: a phone case is light and narrow on a
  light backdrop, so only its outline counts as "painted" (measured share 2.5 %). A capture is refused when
  the box is under 12 % on either axis or its area is under 4 %. A pixel-share floor rejected every case.
- Readiness is three painted frames after the decal exists, and an empty capture is retried twice before the
  card gives up: a print-area mockup adds its plane when the texture lands, which can be before the camera
  has framed the model. A frame
  taken before the model was framed is a backdrop with a speck, and caching it made the card empty for good.
- The snapshot cache key is `mh-fashion-card-3d-v2`, and stored entries shorter than 3 KB are dropped. If a
  card picture is ever wrong again, bump the key (and the service worker `VERSION`) rather than asking the
  owner to clear storage.

## Admin forms and the hydration snapshot (`apps/web/src/lib/admin-demo-store.ts`)
- `useAdminDemoData` is `useSyncExternalStore(subscribe, readAdminDemoData, readSeedSnapshot)`, so the
  first client render (hydration) sees `createAdminDemoData()`, not this browser's saved data. A
  `useState(data.settings)` seeded from that render pins the **seed** values forever, and the next Save
  writes them back over what was stored. `AdminSettings` now keeps a `draft` that starts `null`
  (`const form = draft ?? data.settings`) and clears on save/reset. Verified in Chromium: save ->
  reload shows the saved name and rate, a second save of another field no longer reverts them, and
  "Reset demo data" returns the seed values.
- Any other admin form that needs to show stored values must derive them from `data`, not seed state
  from it on mount.

## Press sheet on a phone (`apps/web/src/lib/order-print.ts`)
- `openPrintableDocument` uses `window.open("", "_blank")` + `document.write`; a blocked popup falls back
  to downloading the HTML. Measured in Chromium at 390x844: a real click opens the tab and the sheet has
  no sideways scroll (390/390, widest element 378 px) thanks to the viewport meta, the
  `@media (max-width: 640px)` stack and the in-page "Print this sheet" button (hidden under `@media print`).
- A `Runtime.evaluate` click has no user activation, so `window.open` returns null there and you get the
  download fallback. Drive the button with `Input.dispatchMouseEvent` when testing the popup path.

## Slider controls (`components/EditorRangeField.tsx`)
- `RangeField` is the editor's **only** range input: a label, a `${ariaLabel} value` number field and the slider.
  Both `EditorAdjustmentsPanel.tsx` and `EditorPhotoAdjustments.tsx` import it. Do not reintroduce a local
  slider or a bare `type="range"` — `tests/editor-tool-options.test.cjs` counts them and fails.
- The number field holds typed text in a draft until blur, so clearing it is not read as 0; every committed
  value passes `snap` (bounds + slider step). ArrowUp/Down step once, Shift steps ten, double-click returns
  `defaultValue` when one is given.
- Photo fields get the Camera Raw neutral, not a blind 0: white point 100, gamma 1, shadows hue 220, highlights
  hue 45, blending 50, grain size 25, channel 100.

## Pen paths (`lib/editor-pen-path.ts`, `lib/editor-layers.ts`)
- Anchor coordinates are stored **normalized** (0..1). `editorPenPathData` scales them into a 1000x1200 view, so
  anything else that positions geometry from `penPath.anchors` must scale the same way —
  `editorPenEndMarkers` does (`EDITOR_PEN_VIEW_WIDTH/HEIGHT`), and forgetting it parks end markers in the
  canvas' top-left corner.
- A shape layer always resolves a style, so a drawn path's own `dash`/`lineStyle` only paints because
  `EditorLayerPreview` prefers `path.dash ?? shapeDash`. Do not put the shape preset first again: every dotted
  path then paints solid.
- Verify pen drawing with real CDP input, not synthetic DOM events: `Input.dispatchMouseEvent` pressed/released
  per anchor and `Input.dispatchKeyEvent` Enter to commit. Pick the tool options in **separate** evaluate ticks
  (React batches one task, so three `.click()`s in one call keep only the last change).

## R2 listing Worker (`mhfashionwk`)
- `Worker/r2-list.ts` is a single-file ES-module Worker the owner pastes into the dashboard Worker
  `mhfashionwk.mhfashionmm.workers.dev` (binding `R2` → `mh-fashion-assets`); `Doc/R2-LIST-WORKER.md` is the
  setup page. It answers the bucket as JSON, **grouped** into `glb` (GLB models), `mockups` (SVG mockups),
  `designs` (Design SVG) and `other`, plus `?group=`, `?prefix=`, `?tree=1`, `?keys=1` and `?save=<key>`
  behind a `MANIFEST_TOKEN` secret.
- **It never builds a URL.** The owner's rule is that a bucket file is shown as JSON only, never as a
  clickable link, so do not add a `url` field or a `?base=` parameter back.
- Grouping is by top folder (`GLB/`|`models/`, `mockups/`, `designs/`) with a `.glb` extension fallback.
  Object contents still come from the public bucket origin. CORS is `*`; `list()` pages at 1000 keys, so the
  cursor loop is the part that matters.
- `Worker/` holds exactly two files (`assets.ts`, `r2-list.ts`); `tests/repo-layout.test.cjs` pins the pair.
- The site Worker (`mhfashion`) and this listing Worker are different services; do not merge them.

## Admin design upload writes into R2 (`app/api/admin/designs/route.ts`)
- **Admin → Designs saves the SVG straight into the bucket** at `designs/<Family>/<Name>.svg`; the record
  keeps the returned public URL, so the artwork is in R2 the moment the drawer is saved. `Doc/R2-STORAGE.md`
  §8 is the contract.
- `designFamilyForTypes` (in `lib/admin-designs.ts`) picks the folder: Phone Cover → `Phones`, Tote Bag →
  `Bags`, otherwise the category's family (`T-Shirts`, `Hoodies`, `Cups`, …), `Designs` when nothing is
  chosen. `svgTextFromDataUrl` reads the picker's `data:image/svg+xml;utf8,` back into text.
- The route runs `authorizeAdmin` **before** `request.json()`, then `RATE_LIMITS.adminWrite`, validates both
  segments with `isSafeR2Segment`, cleans the SVG with `cleanSvg` and writes through
  `resolveAssetBuckets().public.putObject`. `503 r2_not_configured` means the Worker has no bucket bindings
  (local `next start`, a preview): the screen then keeps the data URL and says so.
- Tests: `tests/admin-design-upload.test.cjs` (family map, data-URL round trip, guard-before-body, key
  shape, the screen's R2-first save).

## The phone pack is the iPhone 17 Pro Max (`lib/r2-assets.ts`)
- `GLB/Phones/iphones/iphone17promax/iphone-17-pro-max.glb` is the model the phone pack loads (verified 200
  on the public bucket). Its 2D print-area SVG is not uploaded yet, so the pack carries
  `mockupModel: "iphone6"` / `mockupFile: "iphone-6"` and the flat card keeps the iphone-6 drawing. When
  `mockups/Phones/iphones/iphone17promax/iphone-17-pro-max.svg` lands, delete those two fields.
- A bag pack is **not** in the table yet: the bag GLB path is unknown (every guessed `GLB/Bags/...` path
  404s). Add it once the owner supplies the URL or the listing Worker is deployed.

## The product picture follows the theme (`globals.css`, `ProductArtwork.tsx`, `ProductCard3D.tsx`)
- **The white box the owner circled in dark mode was the picture's own backdrop.** Three places paint it:
  the flat drawing's studio gradient, the 3D scene's `scene.background`, and the media box's `bg-white`.
  All three follow the theme now.
- The studio gradient is the token `--card-art-backdrop` (`:root` light, `.dark` dark), read by
  `ProductArtwork` as `background: "var(--card-art-backdrop)"` — CSS-only, so the server and the first
  client render agree.
- `Product3DMockup` takes a `backdrop` prop (default `DEFAULT_MOCKUP_BACKDROP` `#f7f8fa`), passed down to
  `GLBGarmentSurface` and `SvgShirtSurface` for `scene.background` and listed in their effect deps. The
  editor keeps the light studio; the shop passes its theme colour.
- `ProductCard3D` reads `useTheme()` and bakes `#f7f8fa` (light) or `#1a1a1a` (dark), and the snapshot cache
  key ends with `|<theme>` so a toggle re-renders instead of showing the other theme's picture.
- `ProductMockupPreview` passes `stageBackdrop` to both viewers (the card and the lightbox) and its media box
  is `bg-white dark:bg-bg` while a photo shows.
- **A case is its own print surface.** `GLBGarmentSurface` hides the exporter's `Print_*` mesh for a T-shirt
  only (`hidePrintSurface`); a phone case or a mug would otherwise be a hole you see the backdrop through —
  which is what made the case look like an empty white box. `Product3DMockup` passes
  `hidePrintSurface={product === "T-Shirt"}`. The phone GLB is `Print_Back` + `Case_Body`, the cup is
  `Print_Wrap` + `Mug_Body`, so the same rule covers both.
- Tests: `tests/theme-backdrop.test.cjs` (token in both themes, no hard-coded white in the dark block, the
  per-theme cache key, the prop wired through).

## Cup and bag GLB paths (owner, 2026-12-17)
- The cup model is `GLB/Cups/cup-11oz.glb` (verified 200). No cup product definition exists yet, so a cup
  card still draws the flat mug on the theme backdrop; adding one means an `EditorProduct` plus a
  `CUP_MOCKUP` definition with one front print area.
- The bag GLB path is still unknown (every guessed `GLB/Bags/...` path 404s) — ask, or read it from the
  listing Worker's `?group=glb` once `mhfashionwk` has its `R2` binding.

## The product card picture is the 3D garment (`components/ProductCard3D.tsx`)
- A card with no photo does **not** draw the flat cartoon any more: it shows the real GLB tee wearing
  the product's design (`designSvgUrl`, else the product name set the way the flat card printed it).
  The owner's reference is a head-on shirt render with the print on the chest.
- One WebGL renderer per card would blow the browser's context limit on a grid of forty, so a card
  **borrows** it: `ProductCard3D` mounts `Product3DMockup` (dynamic import, `ssr: false`, so three.js is
  never in the home page's first bundle), waits for `onReady`, keeps `canvas.toDataURL("image/png")` in a
  module cache and unmounts the scene, which frees the context.
- `onReady` fires from the GLB surface's animation loop once a model is on screen **and** every placement
  has its decal plane (`decalGroupRef.children.length >= placementsRef.current.length`, after 3 frames) —
  not on the first frame, which is empty. `capture` turns on `preserveDrawingBuffer` for that snapshot.
- Card framing: `fitMargin={0.82}` (camera 18 % closer, the editor card's proven value) and
  `initialRotation={0}` (head-on; the product page keeps 18°). A CSS `scaleMultiplier` would not show up in
  `toDataURL`, so zooming the card is a camera change, not a transform.
- Limits: `MAX_CONCURRENT = 2` renders at a time, an `IntersectionObserver` with `rootMargin: "240px"` so a
  long grid only renders what is near the viewport, a 12 s timeout and `failed` set so a model that never
  loads leaves the flat artwork and releases its slot, and a 60-entry snapshot cache keyed
  `product.id|designSvgUrl` (a changed design re-renders that card only).
- `data-product-card-3d` is `loading` | `rendering` | `snapshot` | `artwork`, which is what a probe reads.
  **The flat `ProductArtwork` is only the failure branch** (no WebGL, model error, 12 s timeout): while the
  first frame is on its way the box paints the render's own backdrop (`CARD_BACKDROP` #f7f8fa). Showing the
  flat art first and swapping it for the 3D read as "the wrong picture, then the right one", which the owner
  rejected.
- The picture is **kept between visits** in `mh-fashion-card-3d-v1` (560 px JPEG q0.86, ~13 KB each, 40
  entries, oldest dropped first), so a reload paints the 3D on the first frame. The storage is read in a
  mount effect (not a state initialiser) or the server HTML and the hydration disagree; a read that throws,
  a full quota and a broken entry all fall back to rendering again.
- `productCardDesignSvg` and `productArtInk` live in `ProductArtwork.tsx`: the name print is sized to span
  the artwork width (`700 / (0.62 * longest)`, capped 220) because the decal maps 1000 x 1200 onto the
  chest, where the flat card's 7-21px type would be invisible.
- Verified with software WebGL (swiftshader) at 1440x900 and 390x844: ten home-page cards all reach
  `snapshot` within ~12 s, the print is centred and unclipped, and the phone has no horizontal overflow.

## The product page's 3D garment wears the design (`components/ProductMockupPreview.tsx`)
- The 3D viewer always has artwork, in this order: the product's own design file (`products.design_svg_url`,
  migration `SQL/0014_product_design_svg.sql`), else the design open in the editor (`design.kind === "layers"`,
  serialised from a hidden `EditorDesignExport` through `serializeArtworkSvg`), else the product name print
  (`productNameArtworkFragment`, the same type the card uses). A blank shirt is a bug, not a state.
- The Lost-in-Space **sample** artwork fetch is gone on purpose. The Illustrator file it pointed at declares
  DTD entities, so `DOMParser` reports a parser error and the extract returned nothing — the storefront showed a
  blank tee. Never reintroduce a sample of another product's design.
- `products.design_svg_url` is read by `lib/products.ts` (`PRODUCT_COLUMNS`), and every listing goes through
  `withDesignColumn`, which retries the plain column list on a 42703 so an un-migrated shop still lists. A new
  product query must use it, or that page alone breaks before the migration runs.
- A draft layer is validated by `designLayersHaveArtwork` before serialising, and the serialisation waits one
  `requestAnimationFrame` so the hidden SVG has committed. A shape path needs both `d` and `points`: `points`
  is what the sanitiser checks, `d` is what paints, so a hand-written draft with only `points` renders nothing.

## Buying-box option controls (`ProductDetailClient.tsx`)
- Every option control is **28 px tall** (32 on a coarse pointer): the size boxes, the colour swatches and the
  material / fit / sleeve / GSM pills. `OptionButton` is `inline-flex h-7 min-w-7 items-center justify-center`
  with no `py`, and a swatch is `h-7 w-7`. Per-button padding (`px-1.5 py-1 text-[8px]`) is what made the rows
  ragged — size boxes measured 18 px, fit/sleeve 22 px and swatches 20 px before this.
- The **Size** group passes `width="w-10"` so S / M / L / XL / XXL are all 40 x 28; the other groups size to
  their own label, which is intended.

## Product ratings (`components/ProductReviews.tsx`, `lib/product-reviews.ts`)
- The rating box shows a score, so the page must offer a way to give one: the panel's **Write a review**
  button (`data-review-write`) opens the Reviews tab and focuses the first star (`focusSignal`, bumped on
  every press). A star is `data-review-star="1..5"` with `aria-pressed`; the form is `data-review-form`,
  the fields `data-review-name` / `data-review-comment`, and the answer is `[role="status"]`
  (`data-review-notice`) or `[role="alert"]` (`data-review-problem`) when no star is chosen.
- Reviews are **device-local** (`mh-fashion-product-reviews-v1`, twenty per product, newest first) because
  the shop has no review service. The lead sentence says so — do not turn it back into "reviews will appear
  here", and do not invent a server. A rating outside 1-5, a missing id or a missing date is dropped by
  `normalizeProductReviews`, and a storage that throws still returns the review for this visit.
- The static "4.9 / 126 reviews" figures stay the shop's imported demo numbers; the local list carries its
  own heading ("Your reviews · n · average"), so the two never pretend to be the same set.

## Product card geometry (`components/ProductCard.tsx`)
- The card is a **square**, and that is the owner's box size: `flex h-full aspect-square min-h-0 w-full min-w-0
  flex-col`, with the picture link `relative block min-h-0 flex-1 overflow-hidden rounded-lg` filling whatever
  the name and price leave. Do **not** give the picture its own `aspect-square`: that was tried on 2026-12-08 and
  every card grew ~110 px taller, which the owner rejected ("I asked you to equalise the boxes, not change the
  box size").
- The square only resolves when the parent has a definite height. A wrapper that also holds a row **under** the
  card (`/mh-fashion`'s star line) must be `flex flex-col` and put the card in an `aspect-square w-full min-h-0`
  slot; in a plain block wrapper the card sizes itself from its content, overflows the border and the star row
  paints outside it.
- Listing shells (`/products`, `/new`, `/popular`, `/search`, `/wishlist`) keep `aspect-square overflow-hidden`
  wrappers: they give the card the definite height the square needs.
- Tests: `tests/product-card-box.test.cjs`.

## Collections, listing pages and the More button (`lib/collections.ts`, `ProductGridMore.tsx`)
- One slug per kind, shared by the header's Collections menu, the home page's kind rows and
  `/collections?category=`: `t-shirts`, `kids`, `phone-covers`, `bags`, `cups`, `hoodies`
  (`collectionSlugForType`; an unknown kind falls back to its slugified `productType`).
  `matchesCollection` filters a collection's products, and Kids T-Shirts are **not** part of `t-shirts`.
- Home links: Popular Products → `/popular`, New Arrivals → `/new`. Do not point a View All at `/products`.
- `/collections` reads `searchParams.category` (a Promise in Next 16), filters `getAllProducts(60)` and names
  the collection in the heading; its tiles link to their own `?category=` (plus a Hoodies tile).
- `/new`, `/popular` and `/collections` render through `ProductGridMore`: **two rows** of cards, then a
  `[data-products-more]` "More (n)" button that reveals two more rows per press. The column count is measured
  from the rendered grid (`getComputedStyle(...).gridTemplateColumns`), so a phone shows 2 x 2 and a desktop
  2 x 5 — never hard-code 10.
- Copy: `products.more` (EN "More" / MY "နောက်ထပ်").

## Home rows: the two shelves are the only product rows (owner, 2026-12-13)
- The order on `/` is hero → categories → Popular Products → New Arrivals → promo cards → footer
  (`Plan/PLAN.md` §15.1). There is **no row per product kind**: a kind row held one card and four empty
  slots, which is the empty space the owner rejects.
- The other products (phone cover, bag, mug, hoodie, cap) ride **inside the two shelves**, put there by
  `fillShelf`'s type spread. Do not add a third row, a kind row, or `shelfRowsByType` back; the function is
  deleted and `tests/product-card-box.test.cjs` fails if `data-category-shelf` returns.

## The home page has no one-per-row list (owner, 2026-12-08)
- A "More Products" list under the shelves was tried twice — first with the leftover tees, then with the non-tee
  products — and rejected both times: *"I have said many times it is not this layout."* The other products
  (phone cover, bag, mug, hoodie) belong **as cards in the shelf rows**, exactly like the tees.
- Do not reintroduce a row/list layout, a `ProductRow` component or `data-more-products`. The only product
  presentation on `/` is `ProductStrip`, and a card that does not fit the row is simply not on the page.
- The shelves carry the other kinds through `fillShelf`'s type spread (below), which is what the owner pointed
  at when they circled the New Arrivals row: Skull Case, Tote Bag, Mug 01 and Hoodie X as cards beside Chaos
  Theory.

## Home shelves fill a full row (`lib/product-shelves.ts`)
- `fillShelf(primary, extra, limit)` keeps the shelf's own picks first and tops the row up from the next
  candidates, de-duplicated by id. The home page calls it twice — Popular from `getBestSellers`, New Arrivals
  from `getNewArrivals`, each topped up from the other list and `getAllProducts(60)`.
- A shelf also **spreads product types**: when the catalogue holds a phone cover, a bag or a cup, the row drops
  its last repeat of an over-represented type and takes one of the missing kind (owner, 2026-12-08 — "Popular
  Products and New Arrivals should not be T-shirts only"). The type is `productType`, lower-cased, `other` when
  absent; a one-type catalogue is left exactly as it was.
- Why: a young catalogue can hold one `is_new` row, and the old `newArrivals.length ? newArrivals : products`
  fallback showed a **single card** in a five-column row. Do not go back to that ternary.
- The badges are BEST SELLER / TRENDING / POPULAR by position, so a filled row makes no false "new" claim.

## Product shelves and the Nyein brand
- `components/ProductStrip.tsx` is the only shelf: the home page, `/nyein` **and the product page's Related
  Products** render it, so the card size cannot drift between them. The related list is ten products (two rows
  of five on a wide screen); it used to be four `boxed` cards on a four-column grid, which made them bigger
  than every other shelf. `badges` adds home's BEST SELLER / TRENDING / POPULAR labels; `href` overrides where every
  card link points (the Nyein page falls back to `NYEIN_PIECES`, whose slugs are not in the database, and points
  those cards at `/products` instead of a 404).
- `NyeinPieceCard` was deleted on purpose: it gave the Nyein page its own Buy / Add to Cart pair, and the boxes
  no longer matched the home page. Do not recreate a per-brand card.
- `isDesignEditable` reads `subBrand` as well as `isCustomizable`, so a Nyein row is ready-made even when the
  column is unset. Ready-made products hide the Edit design action and show `READY_MADE_NOTE` instead.

## Product card artwork (`apps/web/src/components/ProductArtwork.tsx`)
- A card with no `product.imageUrl` draws the product instead of showing an empty glyph. `productArtKind`
  maps `productType` (falling back to the name) to tee / hoodie / polo / jersey / cap / cup / bag / phone /
  ball, so a card never shows a garment the shop does not sell. Add a kind there and in `PRINT_AREA` rather
  than special-casing a product by name.
- The colour is deterministic (`productArtColor` on `slug|name`) and the print ink flips by luminance.
  `productArtLines` balances a name onto one or two lines (≤ 8 characters stay on one) and the type size
  uses a 0.72 em uppercase advance — the 0.6 estimate ran "CHAOS THEORY" off the shoulders.
- The studio gradient is on the wrapper element and the SVG is a square viewBox with
  `preserveAspectRatio="xMidYMid meet"`, so the wide card photo box letterboxes without a seam or a crop.
  A background `<rect>` inside the SVG would only cover the square and leave mismatched side bars.
- The wishlist heart sits on `rounded-full bg-white/85 text-[#1a1f16]`: a `text-text-primary` heart was
  white-on-white once the image became light. Keep the accent fill for a saved product.
- Tests: `tests/product-artwork.test.cjs`.

## Asset store (`apps/web/src/lib/asset-store.ts`)
- Two buckets, Plan §12.2.1: `mh-fashion-assets` (public — fonts, designs, elements, brushes, text-styles, mockups,
  models, textures, posts, jersey-mockups, site) and `mh-fashion-private` (catalog snapshots, uploads, saved,
  orders, licences). `isSafeAssetKey(key, "public" | "private")` refuses a key from the other bucket.
- Text methods (`get` / `put`) are for `meta.json` and the snapshots. Files use `getObject`, `putObject` (content type,
  cache class, custom metadata) and `head`. `assetCacheControl(key)` picks the class from the prefix: fonts, brushes and
  textures are `immutable`, everything else public is `revalidate`, the private bucket is `private, no-store`.
- The rebuild reads **sources from the public bucket** and writes **snapshots to the private one**
  (`writeAssetCatalogue(source, snapshots, kind, now)`, `rebuildAssetCatalogues(buckets, ...)`); a snapshot carries the
  `issues` list, so it must never be public. `resolveAssetBuckets()` needs both bindings and answers `null` otherwise.
- `buildMockupCatalogue` groups `mockups/<kind>/<slug>/<look>.<ext>` (kind `product` / `editor` / `3d`), so `product` is
  never read as a product slug. An older flat `mockups/<slug>/<look>.<ext>` is still read as a `product` look and is
  also listed as an issue telling the shop to move it.
- Designs use the folder form `designs/<slug>/design.svg` + `meta.json`. A single file under `designs/` is an issue.
- Keys are built, never typed: `buildAssetKey(shape, vars)` and `identifyAssetKey(key)` in
  `apps/web/src/lib/asset-keys.ts` work from the `ASSET_SHAPES` table (bucket, extensions, size limit, path), so the
  admin form, the Worker and the checker cannot drift from Plan §12.2.2. `npm run assets:check -- <folder>` checks a
  copy of the bucket before an upload with those rules plus the catalogue builders.
- A file is judged by its bytes, not its name: `asset-file-type.ts` has `sniffAssetType` (png, jpg, webp, woff2, ttf,
  otf, glb, pdf, svg, json, csv, html), `imageSize` for PNG/JPEG/WebP and `cleanSvg`, which strips scripts, `on*`
  attributes and external `href`s. `checkAssetContent(key, bytes)` combines them with the shape's size and pixel limits
  (brush 512 px, texture 2048 px) and returns the cleaned SVG plus notes; the check script prints a note and keeps the
  file, and refuses a mislabeled or oversized one.
- **The asset service is its own Worker** (Plan §12.1): `Worker/assets.ts` (one file) exports `fetch`, `queue` and
  `scheduled`, configured by `wrangler.assets.jsonc` at the root and deployed by `.github/workflows/deploy-assets-worker.yml`.
  It imports the app's rules by **relative** path, so the shared libs (`asset-store`, `asset-file-type`, `asset-keys`,
  `asset-catalogue`, `asset-routes`, `asset-catalogue-rebuild`, `asset-events`, `asset-access`, `asset-session`,
  `asset-store-cloudflare`) must not use `@/lib` aliases — wrangler's bundler only resolves relative paths here.
  `asset-store-r2.ts` is the Next-only resolver and imports `@opennextjs/cloudflare`; keep that import out of the Worker.
- Worker routes: `GET /api/assets/<kind>` and `/api/assets/mockups/<slug>` (public, CORS to `ASSETS_SITE_ORIGIN`),
  `GET /api/admin/assets/issues` and `PUT /api/admin/assets` (admin), `GET /api/private/<key>` (owner or admin),
  `GET /api/assets/issues` (public, but the app's own route is now admin-only). Writes and private reads are rate
  limited per caller in the isolate (`WORKER_RATE_LIMITS`, 30 and 120 a minute; `resetWorkerRateLimits()` in tests).
  Auth is the Worker's own:
  `verifySupabaseUser` asks Supabase `/auth/v1/user` with the bearer token; `canReadPrivateAsset` decides the rest.
- Uploads: `POST /api/uploads` (Supabase token, 2 MB, bytes sniffed, twenty an hour via `tmp/<user>/quota.json`)
  and `POST /api/uploads/promote` (moves a saved design's photos to `uploads/<user>/`). Order files:
  `order-assets.ts` (`orderFileKey`, `orderDesignKey`, `writeOrderFiles`, which refuses a second write).
- `tests/assets-worker.test.cjs` drives the Worker over memory buckets (`handleRequest(request, env, { buckets, viewer })`),
  and `npx wrangler deploy --dry-run --config wrangler.assets.jsonc` verifies the bundle. A dry run creates `.wrangler/`
  at the root; delete it, or `tests/repo-layout.test.cjs` fails.
- `deploy-assets-worker.yml` fails on every push until `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exist (the
  repository still has no Actions secrets) — that is the same missing-secret failure as the site deploy, not a code fault.
- **The session token cannot push a workflow file.** `.github/workflows/deploy-assets-worker.yml` and
  `backup-assets.yml` are written but a push that creates them returns `refusing to allow a Personal Access Token to
  create or update workflow ... without workflow scope`. They are kept verbatim in `Doc/ASSETS-WORKER-DEPLOY.md`; a
  token with `workflow` scope (or the GitHub web editor) must add them. Do not `git add` them into a push again until
  the token has that scope, or the whole push is rejected.
- Delivery fee: `lib/delivery-quote.ts` + `POST /api/delivery/quote` (Plan §16 P1-5). The courier is
  `MH_DELIVERY_URL` / `MH_DELIVERY_TOKEN`; every failure (no endpoint, 8 s timeout, non-200, no `feeKs`) falls back
  to `DELIVERY_FEE_TABLE` with `source: "table"` and a note, so checkout never blocks. Change the table, not the
  callers, when MH Delivery confirms its rates.
- Rate limiting: `enforceRateLimit` resolves `RATE_LIMIT_KV` from the Workers context once per isolate
  (`ensureDurableStore` in `lib/rate-limit.ts`); without the binding it stays on module memory. The binding is
  commented in `apps/web/wrangler.jsonc` until the namespace exists.
- `asset-events.ts` maps a changed key to the catalogue it changes (`ASSET_SOURCE_RULES`, `kindForAssetKey`,
  `kindsForAssetKeys`) for the R2 → Queue → `queue` handler of Plan §12.2.9. `rebuildAssetCatalogues(buckets, now, log,
  kinds)` takes that list, so one event rebuilds one kind and leaves the other snapshots alone.

## Guide menu (`apps/web/src/app/guide/page.tsx`, `guide/[slug]/page.tsx`)
- The row under the categories reads **Other Guide** and must open a **post list**, like every other guide row.
  It resolves `otherGuide` from the catalogue (`/other/i` on slug or name) and links to that category's listing,
  falling back to `/guide#articles`. Never point it at `/guide/editor-guide`: that is one article, not a guide.
- The filter header above the post grid has **no "Clear" link** — the owner removed it. Only "View All Posts" stays.
- `data-guide-editor` is the hook the HTTP tests strip; keep it on the row.

## Edit sidebar rail (`apps/web/src/components/EditorEditSidebar.tsx`)
- The rail order is **Designs, Elements, Photos, Patterns, Text, Uploads, Image Create**, and
  `tests/canvas-shell.test.cjs` pins that order; `tests/editor-touch.cjs` pins the seven
  `Open <Section> in Edit sidebar` labels.
- Photos come from `lib/editor-photo-library.ts` (`MH_PHOTO_LIBRARY`, placeholder Lorem Picsum stock with
  `placeholder: true`) and enter the canvas through `addCanvasPhoto` in `EditorCanvas`, which builds an
  image layer with `imageLayerBox`. Patterns come from `lib/editor-pattern-library.ts`
  (`MH_PATTERN_LIBRARY` -> `MH_PATTERN_LAYERS`) and enter through the Elements path, because a pattern is
  a shape layer.
- Pattern `d` strings must stay inside the 1000 x 1200 artwork space: unclipped diagonal bars made the
  layer bounds reach -1200..2194 and hung the transform box a canvas-width off each side. Tile widths
  also have to be computed, not hand-counted (the first wave tile covered a quarter of the canvas).
- Adding a canvas insertion means bumping the `revealLayersStack();` count assertion in
  `tests/canvas-shell.test.cjs` (it is 6: text, element, design, photo, upload, gradient).

## Admin sidebar (AdminShell.tsx)
- The sidebar is one dark panel (`bg-[#11171b]`). The nav scrolls with `.admin-scroll-dark` (defined in
  `app/globals.css`); without it the platform scrollbar paints a light grey band down the panel and the
  sidebar looks split in two.
- The "Create. Print. Wear." card is pinned **below** the nav (`shrink-0`), not inside it: inside the scroll
  area the fold cut the card in half. The nav is `min-h-0 flex-1` so it scrolls instead of growing.
- The sidebar's own rows must not carry the page's `md:ml-[224px]` content margin. It leaked onto the user
  row's name block once and pushed the name/email outside the 224 px panel.
- Tests: `tests/admin-sidebar-colour.test.cjs` (source contracts) and `tests/admin-drawer-a11y.cjs`, which
  must pick the drawer opener with `button[aria-label^="Open "]` **minus** `[data-admin-nav-toggle]`, because
  "Open navigation" is the first visible match, and must read the toggle by `[data-admin-nav-toggle]` because
  its label flips to "Close navigation" when open.

## Phone bottom sheet (Adjustments panel)
- Below 768 px the panel is a bottom sheet: `data-dock-side="bottom"` and `data-adjustments-sheet="true"`,
  chosen by `useSyncExternalStore` over `(max-width: 767px)`.
- It is a **flow** child of the workspace column (`flex flex-col`; viewport `max-md:relative max-md:inset-auto
  max-md:min-h-0 max-md:flex-1`), so it shrinks the canvas area rather than covering it. Do not turn it back into
  an `absolute` overlay: that covered the mock-up and the tools bar.
- `max-h-[32vh]` plus `marginBottom: sheetOffset` (the measured tools-bar inset) keeps it above the tools bar.
  Measure that inset from the sheet's column (`viewportRef.current.parentElement`), never from the scroller,
  which the sheet shrinks (a circular measurement).
- Opening the sheet scrolls the print canvas back into view; the docked "Return to Layers" arrow is hidden
  while the sheet is open and its own close button toggles back to Layers.

## Gradient tool box
- `EditorGradientToolSettings` has `angle` and `opacity`. `editorGradientFromToolSettings` rotates a new
  layer to that angle; `editorGradientClickAxis` is the ramp a click (no drag) lays.
- A click on an existing gradient re-aims it at its **own** angle, not the tool's, so re-aiming never snaps it.
- A new layer takes the tool's opacity; the box also shows the selected layer's stops via `GradientEditor`.

## Saved presets and recents (`lib/editor-presets.ts`)
- Presets are per tool (brush, pencil, eraser, pen, gradient, text) and live in
  `mh-fashion-editor-presets-v1`; recents (last 6 colours and fonts) in `mh-fashion-editor-recents-v1`.
- Read lazily with `useState(() => readEditor…)` — the Adjustments panel is closed on the first render, so
  there is no hydration mismatch, and `react-hooks/set-state-in-effect` stays quiet. Persist inside
  `storePresets` / the `recents` effect, not in a `setState` updater.
- Only a *change* is recorded (`lastRecentColourRef` / `lastRecentFontRef`), so the tool's starting colour
  and font never fill the lists. A recent font sets the Text tool and the selected text layer.
- Names: trimmed, single-spaced, 40 chars, ` (2)` on a clash, 24 presets per tool. Reads drop junk and
  ignore a storage that throws.

## Eyedropper (`lib/editor-colour-sample.ts`, `EditorCanvas.tsx`)
- `window.EyeDropper` first, canvas sampling as the fallback: the artwork is serialised through the export
  renderer and one pixel is read, so the colour is what is painted, not a layer's declared fill. Transparent
  pixels blend to `#FFFFFF` (the paper).
- The press must be handled in **three** places or the tool looks dead: `startArtworkStroke` (plus
  `eyedropper` in `CANVAS_OUTSIDE_TOOLS`, or the pasteboard never receives it), `startSelectionBoxPress`
  (the transform box covers the selected layer) and `startCanvasLayerResize` (its handles).
- It is a one-shot tool: `toolBeforeEyedropperRef` hands the canvas back to the previous tool after a pick.

## Admin sidebar behind the menu button (`components/admin/AdminShell.tsx`)
- One full-width sticky top bar: **☰ · brand (MH FASHION. / SUPER ADMIN · PREVIEW) · search · actions**.
  The brand belongs there, between the menu button and the search — not inside the sidebar — and the bar
  must measure the same open and closed (the sidebar slides underneath at `top:64px`, content gains
  `md:ml-[224px]`).
- The ☰ (`[data-admin-nav-toggle]`) toggles the sidebar at **every** width; it starts closed, collapses to
  `w-0` with `inert`, and Escape closes it and refocuses the button. Do not restore the old `md:hidden` on
  the toggle or the always-open desktop sidebar.
- The aside is `position: fixed` under the header, not `sticky`: a sticky sibling of a short content column
  has no travel room and scrolls away (measured: aside top 17px after a 47px scroll until this was fixed).
- The width animation needs the inner fixed-width column: the aside animates `w-0 ↔ w-[224px]` with
  `overflow-hidden`; without the inner `w-[224px]` wrapper every row reflows while it slides.
- `ADMIN_NAV` in `lib/admin-nav.ts` is the single list of admin sections (`AdminShell` maps it onto icons);
  `ADMIN_MODULES` (the Settings permission list) must stay identical. `tests/admin-menu.test.cjs` pins both.
- The storefront header is **not** the place for an admin menu (that was a scope mistake on 2026-11-21 and
  was reverted). Keep `/admin` out of the shop chrome.
- Jersey mapping is removed for now (owner, 2026-11-21); it returns as part of the post upload. Seed jersey
  types in `lib/admin-demo-data.ts` are data only.

## Header switchers (`apps/web/src/components/HeaderActions.tsx`, `MobileNav.tsx`, `SwitcherIcons.tsx`)
- **Owner request 2026-11-21: icon-only.** The `EN / MM` and `Ks / $` text pills are gone on purpose and
  `tests/canvas-shell.test.cjs` fails if they come back.
- Header: two 22px circle buttons. The language button shows the **active** flag (Union Jack for `en`,
  Myanmar tricolour for `my`, both hand-drawn in `SwitcherIcons.tsx`); the currency button shows a
  `Banknote` for `Ks` and a `CircleDollarSign` for `USD`. Tapping toggles.
- Drawer: two flag buttons with `aria-pressed` and an accent ring on the active one, and a currency row
  whose icon carries the state.
- The earlier "never use an icon" rule was about a *single* icon that looked identical in both states —
  that reads as decoration. The current icons change with the state, and each control still carries
  `aria-label` + `title` naming the current value and `data-header-language` / `data-header-currency`.
  Keep all three or the state becomes invisible again.
- `<html lang>` follows the locale: `LocaleProvider` sets `document.documentElement.lang` to `en` / `my`
  on every change, so a screen reader uses the right voice for Burmese. It used to stay `en` always.
- Two `[data-header-language]` nodes exist in the DOM at every width (the header button and the mobile
  drawer's pill group), so a test must click `button[data-header-language]`; the first match is a `div`
  whose `click()` does nothing.

## Account section nav (`app/account/page.tsx`)
- The desktop sidebar swaps the whole panel in place, so each nav button carries
  `aria-current="page"` when it is the shown section, and `active` changing moves the focus to the section
  `<h1>` (`tabIndex={-1}`). Without it the focus stayed on the nav button and nothing said what the page
  now showed. The dashboard and the other sections render different `<h1>`s, and both take the same ref
  because only one is mounted at a time.
- `tests/storefront-e2e.cjs` clicks the nav at 1440px (the aside is `xl:flex`) and asserts the current
  marker, the heading text and the focused element.

## Wishlist removals (`app/wishlist/page.tsx`)
- Un-hearting a card and "Clear wishlist" both delete the focused button, so the page watches `items` and,
  when the list shrinks, hands the focus to the next card's `[data-wishlist-toggle]` or to the empty-state
  heading (`tabIndex={-1}`). It only takes over when the browser dropped the focus to `<body>`, so a mouse
  user's focus is left alone.
- The same effect announces through `[data-wishlist-notice]` (`role="status"`). It names the product for a
  single removal and says "Wishlist cleared" when several disappear at once, or when the button set
  `clearing.current` — with one item left, "all of them went" and "one went" look identical otherwise.
- `tests/storefront-e2e.cjs` seeds two cards in `localStorage` and drives the hearts with real Enter
  presses.

## Notification panel (`NotificationBell.tsx`)
- The bell is rendered twice (header and phone drawer), so its panel id comes from `useId()`. A static id
  would be duplicated in the document.
- The trigger carries `aria-expanded` / `aria-controls` / `aria-haspopup="dialog"` and names the unread
  count (`Notifications, 2 unread`); the dot is `aria-hidden`. The panel is a labelled `role="dialog"`
  with `tabIndex={-1}`, takes the focus on open, and Escape closes it and returns the focus to the bell.
  Before this it closed only on an outside `mousedown`, which a keyboard user cannot produce.
- Items render as `<ul><li>` so the count is announced; they have no action yet, so they no longer show a
  pointer cursor.
- Testing gotcha: the drawer copy is hidden by desktop CSS, and a panel inside a hidden subtree refuses
  the focus, so probes must select the bell with `getClientRects().length` rather than the first match.

## Cart line removal (`CartPageClient.tsx`)
- Removing a line, or decrementing one whose quantity is 1 (`updateCartQuantity` deletes at 0), destroys
  the button that had the focus, so the focus has to be handed over explicitly: `focusAfterRemoval` moves
  it to the line that takes the slot (`[data-cart-remove]`), falling back to the cart heading and then the
  empty-state heading (`tabIndex={-1}`). Without it the focus lands on `<body>` and a keyboard user is
  back at the top of the page.
- Removals and "Clear cart" are announced through `[data-cart-notice]` (`role="status"`), naming the
  product. The per-line quantity is `aria-live="polite"`.
- `tests/storefront-e2e.cjs` drives this with real Enter key events after seeding two lines in
  `localStorage`, and asserts the surviving line's remove button holds the focus.

## Product page selection state (`ProductDetailClient.tsx`)
- The six option groups (Size, Color, Material, Fit Type, Sleeve, GSM) render through `OptionButton`,
  which carries `aria-pressed={selected}`; the colour swatches carry their own
  `aria-pressed={selectedColor === color.name}`. The highlight colour and the check glyph are `aria-hidden`
  and cannot be read, so without the pressed state a screen reader user cannot tell which variant is
  chosen.
- The price (`[data-product-price]`) and the quantity (`[data-product-quantity]`) are `aria-live="polite"`:
  both change from a button press without moving the focus, so the new value has to be spoken.
- There is **no catalogue locally** (Supabase is not connected), so `/products/<slug>` cannot be rendered
  in this environment. `tests/product-page-a11y.test.cjs` asserts the markup contract against the
  component source, the same way `tests/product-trust-row.test.cjs` does. When a catalogue is available,
  add a real DOM assertion to `tests/storefront-e2e.cjs`.
- `ProductOptions.tsx` is an unused older variant of the same widget, with no pressed state and a dead
  Size Guide button; it is not imported anywhere.

## Motion (`globals.css`, `CategoryRow.tsx`)
- `@media (prefers-reduced-motion: reduce)` kills `.animate-marquee` and collapses every animation and
  transition to `0.01ms` with one iteration, so the drawer opens instantly and spinners settle instead of
  looping. Add new continuous animations under that media query too.
- The block is plain (unlayered) CSS with `!important`, so it beats Tailwind's utilities; keep it outside
  `@layer base` if you extend it.
- `tests/storefront-e2e.cjs` toggles the preference with `Emulation.setEmulatedMedia` and asserts the
  category strip reports `animation-name: none` and the drawer's `transition-duration` collapses. Reset the
  emulation (`features: []`) before later sections, or the phone checks inherit it.

## Colour tokens (light and dark)
- `tests/contrast.test.cjs` reads the tokens straight out of `globals.css` and requires 4.5:1 (WCAG AA for
  normal text) for `text-primary` / `text-secondary` / `text-muted` / `text-faint` / `accent` against both
  `bg` and `bg-surface`, plus `accent-foreground` on `accent`. Add a token there when you add one: the
  light lime used to sit at 3.3:1 as text and under white button text.
- Light mode is the harder palette: `--accent` is `79 122 18` (#4F7A12, 5.09 on white) so white labels on
  a lime button also pass. Dark mode's lime is already far above the threshold.
- `--border` / `--border-light` are hairlines at ~1.3:1 by design; they separate content rather than mark
  a control edge. Do not "fix" them to 3:1 without looking at the light theme, it turns every card into a
  drawn box.

## Keyboard access (`SkipToContent.tsx`, `globals.css`)
- The skip link focuses the page's **`<h1>`**, not a layout wrapper: the header is rendered *inside* each
  page's `<main>`, so a `#main-content` anchor jumped to a point still in front of the header. Every page
  has exactly one `<h1>` (asserted by `assertAccessibleNames`), which makes it a reliable target.
- `:focus-visible { outline: 2px solid rgb(var(--accent)) }` lives in `@layer base` so a component's
  `outline-none` utility still wins where focus is drawn by a border or ring instead (inputs, editor
  overlay). Do not move it out of the base layer: it would repaint the inline text editor's textarea.
- `tests/storefront-e2e.cjs` drives this with real CDP key events (`Input.dispatchKeyEvent`), because a
  programmatic `.focus()` does not reliably set Chrome's keyboard modality and so misses `:focus-visible`.
  The skip link is the first Tab stop, so the header walk has to skip that one state before collecting.

## Drawer and popover keyboard behaviour (`MobileNav.tsx`, `HeaderActions.tsx`, `CartBox.tsx`)
- The phone drawer is always mounted so it can slide, so a closed drawer is marked `inert`: without it
  the off-screen links stayed in the tab order and screen readers read a menu that was not open.
- The hamburger carries `aria-expanded` + `aria-controls="mobile-menu"`; opening focuses the drawer
  (`tabIndex={-1}`), Escape closes it and returns the focus to the hamburger, and Tab wraps between the
  drawer's first and last visible control (filtered by `offsetParent !== null`, because the drawer also
  holds `md:hidden` rows).
- The cart popover (`#header-cart-panel`, `role="dialog"`) is opened from a button with
  `aria-expanded` + `aria-controls`; Escape closes it and focuses the button again. It only closed on a
  click outside before, which left a keyboard user with no way out.
- `tests/storefront-e2e.cjs` asserts all of this with real CDP key events at 390x844 and 1440x900.

## Status announcements (`HeaderActions.tsx`, `CheckoutClient.tsx`, `EditorToolsBar.tsx`)
- The cart badge is a picture of a number, so the header cart button names its count
  (`Cart, 2 in the cart`) and a `role="status"` sr-only line announces the change. The wishlist link
  does the same (`Wishlist, 3 saved to the wishlist`). Both need the `actions.cartItems` /
  `actions.wishlistItems` keys in **both** locales.
- Placing an order swaps the form for the confirmation, so the heading takes focus
  (`tabIndex={-1}` + ref effect on `order`); without it focus falls to the page top and nothing is said.
- The editor's own live region carries `data-editor-notice`. Tests must select it by that marker:
  a bare `[role="status"]` query now matches the header cart region first and reads `""`.

## Checkout validation (`apps/web/src/lib/checkout.ts`, `CheckoutClient.tsx`)
- `checkoutAddressIssues(address, note)` returns one message per field (`name` / `phone` / `address` /
  `township` / `city` / `note`); `validateCheckout` builds its summary list from those same messages, so
  the summary and the inline problems cannot drift apart. Do not re-derive a rule in the component.
- The checkout only shows field problems after a submit attempt (`issues.length`), and each field gets
  `aria-invalid` plus `aria-describedby="checkout-<field>-problem"`. The summary `role="alert"` alone
  left a screen-reader user unable to tell which input was wrong.

## Editor draft restore (`apps/web/src/lib/design-draft.ts`, `EditorCanvas.tsx`)
- The draft payload is `{ layers, placement }`; `placement[id] = { offset, scale, rotation }`. `readDesignDraftSnapshot()` reads it, `saveDesignDraft(layers, placement)` writes it.
- The editor restores the draft in a **post-mount effect**, not a state initialiser: the server render and the first client render must stay identical or hydration mismatches. That is why the effect carries `// eslint-disable-next-line react-hooks/set-state-in-effect`.
- `designLayersHaveArtwork()` gates the restore, so a draft holding only blank layers still opens on one blank layer. A refused write shows the storage notice once (`draftWarningShownRef`).
- `tests/editor-touch.cjs` clears `local_storage` for the origin at the start of every `load()`: with the restore in place, sections would otherwise inherit the previous section's layers and `[aria-label="Select Layer 1"]` would not exist.
- `tests/product-mockup.test.cjs` asserts the draft call site by regex; changing the debounce body means updating that test too.

## Font library (`apps/web/src/lib/editor-fonts.ts`, `editor-font-library.ts`)
- The picker's fonts come from `<NEXT_PUBLIC_R2_PUBLIC_URL>/fonts/manifest.json`. No bucket address, a missing manifest or a broken one all end as an empty list, and `EDITOR_SYSTEM_FONTS` (the original eight) is shown instead — so nothing on screen changes until fonts are uploaded.
- A layer stores the family **name** (`text.fontFamily`), and a manifest font loads as `@font-face` with `font-family: '<name>'`. Do not rewrite stored designs to a new family string.
- `parseEditorFontManifest` skips an entry (naming it in `skipped`) when the slug is not lowercase-dashed, the name is missing or duplicated, the shelf is unknown, no file is a bucket-relative `.woff2`, or there is no licence.
- Only fonts used by a text layer are fetched: `fontsInUse()` matches the first family of the CSS stack, ignores disabled fonts (their layers fall back to the stack) and `applyEditorFontFaces` never injects the same slug twice.
- `unicode-range` splits Latin and Myanmar, so a large Myanmar file downloads only for Myanmar text.
- The download embeds the used fonts: `designExportFontCss()` fetches each used woff2 and `designExportDocument({ fontCss })` puts the rules in `<defs><style><![CDATA[...]]></style></defs>` before the artwork. The PNG is rasterised through an `<img>`, which cannot fetch a font, so without this the customer's file would paint a fallback. A file that fails to download is skipped, never fatal.
- An open Font section loads one file per font so each row paints in its own face (`previewFontFile` → `applyEditorFontPreviews`, keyed `<slug>#preview` so the full load later still adds the other weights). Nothing is fetched while the section is closed and the artwork uses no hosted font.
- Before an upload, `npm run fonts:check -- path/to/fonts` runs the same parser over a local copy of the folder and reports dropped entries, listed-but-absent files and files over 1 MB; it exits 1 so it can gate the upload. Pass either the bucket root or the `fonts/` folder — both resolve.
- Still open: the R2 upload + CORS rule, licence checks, embedding (or outlining) in the press bundle SVG, and the admin-driven list.

## E4 / E6 helpers are groundwork only (plan decision)
- `apps/web/src/lib/editor-align.ts` and `editor-snap.ts` are pure and unit-tested, but **nothing calls them yet**. The owner decided (2026-11-21) that align and snap target the per-mockup design areas, and both items wait for that discussion. Do not wire them to `ARTWORK_PRINT_AREA` or any panel control before that decision; it was wired once and reverted for exactly this reason.

## Pushing from this workspace (important)
- The ambient `GITHUB_TOKEN` and the git credential helper token are the **same GitHub App
  installation token** (`x-oauth-client-id: Iv23lizrrwLGm04hszl7`), and it has **read-only
  Contents**. `git push` fails with `403 ... denied to mhfashion`, and the REST write
  endpoints (`POST /git/refs`) also return `403 Resource not accessible by integration`.
- `git fetch` and the read APIs work fine, so local branches can be kept current with
  `origin/main`, but a push needs a token with `Contents: write` (or a human pushing).
- A PAT pasted into chat on 2026-11-21 (`github_pat_11CNAE4QQ…`) was rejected by
  `GET https://api.github.com/user` with `401 Bad credentials`, and `git push` with it returned
  `Invalid username or token` / `403`. Treat a pasted token as unusable until the API accepts it.
- A fine-grained PAT pasted into chat was rejected with `Invalid username or token` and
  `GET /user` returned `401 Bad credentials`, so check the token with the API before
  retrying a push; the length can look right (93 chars) and still be revoked or mistyped.
- A fine-grained PAT pasted into the chat came back `401 Bad credentials` on both `git push` and
  `GET /api/user` (GitHub revokes tokens it finds in public content, and the conversation may be
  logged), so ask for a fresh `Contents: write` token rather than reusing a pasted one.
- A `Contents: write`-only PAT pushed ordinary commits to `main` but was rejected for
  `.github/workflows/*` (`refusing to allow a Personal Access Token to create or update workflow ...
  without workflow scope`), which needed `git reset --soft HEAD~1 && git reset` to untrack the files.
  On 2026-11-21 the owner supplied a PAT **with** Workflows write and `1294c7a` added
  `.github/workflows/deploy-assets-worker.yml` and `backup-assets.yml`; both are tracked now, so the
  push token needs `Contents: write` **and** `Workflows: write` for any future change under
  `.github/workflows/`.
- To push without persisting the credential, pass a write-capable token inline and leave
  `origin` alone, so the read-only URL in `.git/config` is never overwritten:
  `git push "https://x-access-token:$TOKEN@github.com/mhfashion/mhfashion.git" HEAD:main`
- Assign the token in its **own** statement first (`T='github_pat_...'`). `T=... curl -H "…$T"`
  expands `$T` before the temporary assignment applies, so the request goes out with an empty token
  and the API answers `401` — that is a quoting bug, not an invalid token.
- Verified 2026-11-21: an owner-supplied fine-grained PAT pushed `5a1988c..9240c8a` to `main`.
- 2026-11-21: a PAT pasted into the chat authenticated as `mhfashion` for `git ls-remote`
  but was denied on push (`Permission to mhfashion/mhfashion.git denied to mhfashion`, 403)
  and returned `401 Bad credentials` from the REST API — i.e. read-only or already revoked.
  Pasting a PAT into a chat can trip GitHub secret scanning and revoke it; ask for a fresh
  fine-grained PAT with `Contents: write` on `mhfashion/mhfashion` instead of reusing one.
- The owner supplied a fine-grained PAT with `Contents: write`. It lives **outside the repo** at
  `~/.mh_push_token` (mode 600) and is used through `~/push-mhfashion.sh`, which pushes
  `HEAD:main` with the token inline. Never copy the token into a tracked file, and do not print it.
  PATs expire: if the push returns `401 Bad credentials`, ask the owner for a fresh one.
- `GET /repos/mhfashion/mhfashion` reports `permissions: {admin, maintain, push, ...}: true` for the
  ambient token, but every write still fails (`git push` → `403 denied to mhfashion`,
  `POST /git/refs` → `403 Resource not accessible by integration`). Do not trust that field; test a
  write before promising a push. `-c credential.helper=` does not help, so it is not the helper.
- A **fine-grained PAT with `Contents: Read and write`** does work for `git push` when passed inline
  (`https://x-access-token:$PAT@github.com/...`). It does **not** allow `POST /pulls` — that needs
  `Pull requests: Read and write` as its own fine-grained permission, and without it the API answers
  `403 Resource not accessible by personal access token`. `create_pr` uses the ambient read-only token
  and fails the same way. So open the PR *before* fast-forwarding `main`, or ask for the extra scope.
- 2026-11-21: of two PATs pasted into the chat, the first returned `401 Bad credentials` and the
  second (a fresh `Contents: Read and write` fine-grained PAT) pushed `4ce9e17` and `270b395` to
  `main` inline. Check `GET /user` with a pasted token before retrying a push; a revoked one looks
  the same length as a good one. The two deploy workflows then failed at their first step,
  `Check required Cloudflare secrets` — still no Actions secrets — not on the code.
- Never `git reset --hard origin/main` without a `git fetch` first: the tracking ref lags, and the
  reset silently drops local commits that were already pushed (recover them from the pushed branch).

## No search bar on a listing page (owner, 2026-12-08)
- The header's search box is the shop's **only** search input. `/search` used to render its own rounded
  bar (`data-search-form`, `components/SearchField.tsx`) under the header; the owner rejected it — *"never
  keep a search bar like this"* — so the component and the form are deleted.
- `/search` still answers `?q=` (the header, the suggestion panel and `MobileNav` push that URL) and keeps
  `data-search-results` / `data-search-empty` / `data-search-idle`; the results view carries an `sr-only`
  `<h1>` so the route keeps exactly one heading.
- Never navigate a "View All" to `/search?q=…`: a collection row goes to `/collections?category=<slug>`
  (that is how the owner found the bar in the first place).

## Search text (`apps/web/src/lib/search-text.ts`, Plan §17 S1/S2/S5)
- `normalizeSearchText` is the one fold: NFC, zero-width removed, spaces collapsed, lower case, and each run of
  Myanmar signs that follows a consonant put into Unicode's storage order (medial ya/ra/wa/ha, e, i/u/ai, anusvara,
  aa, dot below, visarga, asat). U+1039 (virama) must stay out of that table: it joins the next consonant.
- `matchesSearchQuery(haystack, query)` needs **every** query word, so `street portrait` matches "Street portrait"
  and `street hoodie` matches nothing. An empty query matches everything.
- The Edit sidebar's five lists, the font picker and all eleven admin screens use it; do not reintroduce a local
  `toLowerCase().includes(...)` filter, `tests/search-text.test.cjs` fails if one comes back.
- The guide keeps **phrase** matching (`searchableText.includes(normalizedQuery)`) on purpose: word-wise matching
  over a whole article body matches almost anything.
- The storefront's `normalizeSearchQuery` folds with `normalizeSearchText` and then applies its allow-list and
  60-character cap; that allow-list is the PostgREST safety rule, so keep it.

## Search text in SQL (`SQL/0009_search_text.sql`, Plan §17 S2/S4)
- `public.normalize_search_text` is the SQL twin of `normalizeSearchText`: keep the two in step, or a query folded
  in the app stops matching a column folded in the database.
- `products.search_text` is built by a `before insert or update` trigger from name, `name_my`, slug, brand, type,
  tags and aliases; `guide_posts.search_text` from title, excerpt, SEO text and every section. Backfill with the
  two `update ... where search_text is distinct from ...` statements when adding fields.
- `searchProducts` reads `search_text` (80 rows in, 40 out) and ranks with `lib/search-rank.ts`; when the column is
  missing (`42703`) it retries the old three-column `or()`. Keep that fallback: the deploy and the migration are
  not one step.
- `tests/search-sql.test.cjs` is the real check. It needs `psql` plus `SEARCH_SQL_TEST_URL`
  (`postgres:///postgres` locally) and creates a throwaway database; without them it skips, so CI stays green.
  Locally: `sudo apt-get install -y postgresql && sudo service postgresql start`, then
  `SEARCH_SQL_TEST_URL=postgres:///postgres node --test tests/search-sql.test.cjs`.

## Typo search and the grouped `/search` page (Plan §17 S3/S6)
- `SQL/0010_search_trigram.sql` needs `pg_trgm`. Use `word_similarity` with `<%` (`folded.term <% search_text`),
  not `similarity` with `%`: the whole column dilutes a typo to 0.16 where the word form scores 0.73, and only
  `<%` lets the GIN index answer. The function sets `pg_trgm.word_similarity_threshold = 0.4` for its own call.
- `searchCatalog` (products.ts) tries the exact search first and calls `search_products_fuzzy` only when nothing
  matched and the term is ≥ 3 characters. `searchProducts` is the thin wrapper that returns only the array.
- Fuzzy rows are kept last via `rankSearchResults(..., { keepUnmatched: true })` (`SEARCH_RANK_APPROXIMATE = 4`).
  Without it the rank drops them, because a typo does not literally match, and the fallback returns nothing.
- The page groups are `products` / `guides` / `designs` with caps 40/10/12 in `lib/search-caps.ts`; `?type=`
  holds the group and an unknown value falls back to products. Guides link to `/guide/<slug>`, designs to
  `/create` (the editor has no design parameter yet).
- `tests/search-http.test.cjs` needs a running server (like `guide-http`), `SEARCH_TEST_ORIGIN` overrides it.
  It checks the tab counts, the guide and design cards and the caps against the real rendered HTML.

## Header search suggestions and the misses log (Plan §17 S6/S8)
- There are **three** header search fields: `data-header-search="desktop"` (inline, `lg+`), `"compact"` (the
  icon popover in `HeaderActions`) and `"mobile"` (the phone drawer in `MobileNav.tsx`). A phone user only ever
  sees the `mobile` one, so a change to suggestions must be wired in all three — they share
  `components/HeaderSearchSuggestions.tsx`.
- The panel fetches `/api/search/suggest` after a 200 ms pause and shows at most five rows (3 products,
  1 guide, 1 design). `useSuggestionsFocus` delays the blur by 150 ms so a click on a row lands first.
- Do not call `setState` synchronously in the suggestion effect (the React lint rule flags it): the debounce
  callback owns `setLoading`, and the panel simply renders nothing under two characters.
- `recordSearchMiss` is called by the suggest route only when nothing matched. It ignores errors: a shop
  without migration 0011 has no such function.
- `top_search_misses` is `service_role` only on purpose. The admin panel reads `/api/admin/search-misses`,
  which returns `{configured:false}` when `SUPABASE_SERVICE_ROLE_KEY` is missing; never grant that function to
  `anon` to make the panel "work".

## Admin search and paging (Plan §17 S9)
- `lib/admin-order-search.ts` holds `orderSearchText`, `customerSearchText`, `ADMIN_PAGE_SIZE` (50),
  `pageSlice` and `nextPageSize`. Both lists use them, so the searched fields cannot drift between screens.
- `matchesSearchQuery` compares the text a second time with every space removed, so `09771234567` finds
  `09 771 234 567`. Without that pass a phone number typed compactly never matches.
- Paging resets by deriving the page size from a `filterKey` during render
  (`paging.key === filterKey ? paging.shown : ADMIN_PAGE_SIZE`). A `useEffect(() => setShown(...))` triggers the
  `react-hooks/set-state-in-effect` warning and paints the old size first.
- The admin lists read the browser demo store, not Supabase. Filtering and paging live in that one module so
  the move to SQL is a swap of the module plus the query.

## Font outline files (plan E17 step 3, decision D14)
- `EditorFontFile.outline` names a bucket-relative `.ttf`/`.otf` beside the woff2; HarfBuzz cannot shape
  woff2, so a weight without one cannot be bent (E19) while it still displays fine.
- A bad `outline` value is dropped silently by the parser (never fatal); `buildFontCatalogue` reports a
  named-but-missing outline as an issue and keeps the font with the field removed.
- Ask `canBendFont` / `outlineFontFile` rather than reading `files[].outline` directly, so E19 and the
  picker agree.

## Tool shortcut keys (plan E21 item 2, `apps/web/src/lib/editor-shortcuts.ts`)
- `editorToolShortcut` owns the plain-letter keys: V H B N P T E U G, `[`/`]` (`event.code` BracketLeft/Right,
  so Shift works), X swap colours, D default colours. Any Ctrl/Meta/Alt, a composition or a text field returns
  null; do not add a key that needs a modifier there or it will fight E13's undo.
- The canvas keeps the handler in `toolShortcutHandlerRef` (rebuilt every render) so it sees the live
  `activeTool` and `toolOptions`; the `[]`-dependency effect only subscribes once.
- `EDITOR_TOOL_SHORTCUTS` is the single list the tools-bar tooltips (`title`, `aria-keyshortcuts`) read.
- X uses the same `swapColors` as the bar button; D restores `EDITOR_DEFAULT_FOREGROUND`/`_BACKGROUND`, which
  are also the editor's initial colours. `stepBrushSize` steps a tenth and clamps to 1–500.

## The Buy gate (plan E12, `apps/web/src/lib/editor-required.ts`)
- `EDITOR_REQUIRED_SELECTIONS` is the eight header boxes in bar order with English and Myanmar labels;
  `missingEditorSelections` treats blank, whitespace, `null` and an absent key as not chosen (a pre-filled
  default counts, decision D7), and `editorSelectionNotice` words the sentence.
- `EditorHeaderBar2` reports the result as `data-editor-missing` / `data-editor-missing-notice`. Buy is
  still `disabled` until E1 lands, so this is the single place the gate will read.
- The notice sorts and de-duplicates by bar order itself; do not pre-sort at the call site.

## Editor Header Bar 2 (`apps/web/src/components/EditorHeaderBar2.tsx`)
- Shared geometry constants keep the Product / GSM / Color / Size / Save / Buy boxes uniform: `FIELD_BOX`, `TRIGGER_BOX`, `ACTION_BOX`, `MENU_BOX`, `MENU_OPTION`, `COLOR_SWATCH`.
- `BoxDropdown` renders its panel through `createPortal` (so the scrollable bar cannot clip it) and sizes the panel to the trigger box width, clamped to the viewport.
- The chevron is absolutely positioned at `right-1.5` and vertically centred so it sits in the same place on every box.
- The Color swatch is a 20x20px rounded square (`rounded-md`), used in both the trigger and the dropdown options.
- Selecting an option updates the price immediately (`data-editor-price`).

## Editor layers and tools outside the print canvas
- Move/resize/rotate on the print canvas use `toCanvasPointUnclamped` in `EditorCanvas.tsx`; the drawing tools use `toCanvasPoint`, which is unclamped too, so a stroke can be painted on the pasteboard around the print area.
- The pasteboard (`[data-editor-pasteboard]`) is measured from the visible viewport and applied as a percentage rect of the canvas box (`PasteboardRect`), so a brush/pencil/pen/shape/gradient/eraser/text gesture can start anywhere the user can see. It used to be a fixed `-inset-24` ring, which silently dropped strokes started further out.
- It is re-measured on `resize`, viewport `scroll`, a `ResizeObserver` on the viewport, and the effect deps (`activeTool`, `zoom`, `pan`, `nodePositions`, `menuOpen`, `visibleMockups`), so zooming, panning, adding a mockup, or opening the menu cannot leave the surface behind.
- On a coarse pointer the surface stops at `PASTEBOARD_TOUCH_RING_PX` (96 local px) around the canvas: a viewport-wide `touch-none` element would swallow the scroll gesture that reaches the mockups. Verified at 390x844 — the pasteboard rect is exactly canvas ± 96.
- The mockup `<section>`s are later siblings at the same z-index, so they still paint above the pasteboard and keep their own input; a Brush press on a mockup creates no stroke.
- A transparent `<rect aria-label="Move selected layer">` overlays the selection outline so a layer parked off-canvas is still grabbable (the artwork itself renders `pointerEvents="none"`).
- `CANVAS_LAYER_TRAVEL_LIMIT` (2400 artwork units) bounds how far a layer can be dragged, so it stays reachable; the pasteboard is clamped to the same limit.
- `MockupArtwork` now receives `layerOffsets`/`layerScales`/`layerOrigins`/`layerRotations` and mirrors the canvas, then clips the artwork to the print area with a `clipPath` in overlay coordinates (`printScale = BASE_ARTWORK_SCALE * safeTransform.scale`). A layer dragged off-canvas therefore disappears from the mockup exactly as it would print.

## Phone and touch checks (`tests/editor-touch.cjs`, 16 sections)
- `EDITOR_CDP_URL` (default `http://127.0.0.1:9222`) must point at the Chromium started with `--remote-debugging-port`; the suite needs a server on port 3000.
- `denseDesign()` covers 25 layers, the 30-step undo floor, a second finger placed mid-stroke, and a portrait→landscape rotation.
- Every pointer handler guards `!event.isPrimary`, so a second touch cannot take over; the check asserts one stroke and ink no taller than the pencil width.
- In landscape the canvas is legitimately **below** the fold: the editor viewport scrolls internally, so assert reachability with `canvasRect.bottom - viewRect.top <= view.scrollHeight`, not against `innerHeight`.
- Tool button labels are `Move`, `Hand tool`, `Pencil tool`, `Pen tool`, `Text tool`, `Brush`, `Eraser tool`, `Shape tools`, `Gradient tool` — `Brush` has no "tool" suffix.
- The run ends with a console guard: `Runtime.enable` is on, every `Runtime.exceptionThrown` and every `console.error`/`console.assert` is collected, and the last section asserts the list is empty. A production React build reports a caught render error through `console.error`, so this is what catches a broken panel. Proved by throwing `Error("guard probe: uncaught")` and calling `console.error("guard probe: logged")` in the page: both are captured.
- Network noise is deliberately not collected (`Log.entryAdded` is off), so an optional asset that 404s does not fail the run.
- `Save` and `Buy` are `disabled` until accounts and payment exist (E1), so a sweep must not treat their dead state as a defect.

## Short phone heights: reserving room under the floating tools bar
- `apps/web/src/lib/editor-viewport.ts` (`editorToolsBarClearance`) returns how much room the scrolling viewport must reserve so the print canvas can be scrolled clear of the floating Tools Bar. It is 0 whenever the canvas is already clear, so the verified 390x844 / 820x1180 / 1280x900 layouts are untouched.
- Reserve it with a **spacer element inside the scroller**, never with `paddingBottom` on the scroller. The scroller is `absolute inset-0`, so its padding inflates its own box: at 740x390 a 289 px padding grew the viewport to 474 px and pushed the editor 150 px under the bottom navigation (`tests/editor-touch.cjs` landscape clearance check catches it).
- The measurement must keep its last answer when either box is still empty (`getBoundingClientRect().height === 0`) and retry at 150/400/900 ms; on a 320x480 first paint the bar has no height yet, and returning 0 there left the canvas with no room at all.
- Verified at 320x480, 320x568, 360x640: scrolled to the end, 0 px of the print canvas stays under the bar (was 146 / 58 / 23), no horizontal overflow.

## Pinch zoom and the scroller's own offset
- `pinchView` in `apps/web/src/lib/editor-pinch.ts` takes the scroller's `scrollX`/`scrollY` and adds their delta since the gesture started to the pan. Chrome anchors the scroll when the zoom makes the workspace taller, so without this the artwork jumps by the anchored amount (72 px measured) even though the finger maths is right.
- Do not `preventDefault()` on a two-finger `touchstart`: it is enough to cancel the whole touch stream on the emulated device and the pinch never runs. Compensate for the scroll instead.

## Hover highlight (canvas ⇄ Layers panel)
- `hoveredLayerId` in `EditorCanvas.tsx` drives both directions: the canvas Move surface sets it on
  pointer move, and `EditorLayersPanel` sets it from a row's `onPointerEnter`/`onPointerLeave`.
- The canvas outline is `[data-editor-hover-outline="true"]` and is drawn **only when the hovered layer
  is not selected**, so it never doubles the solid transform box. The row carries `data-layer-hovered`.
- A layer row has no `aria-pressed` of its own: the "Select <name> artwork" button inside it does. Read
  the selection from that button, not from `[data-layer-id][aria-pressed]` (that selector matches nothing).

## Asset libraries and the customer folder (Plan §12.2.2, built 2026-11-21)
- Public keys: `photos/<slug>/{photo.<webp|png|jpg>,thumb.webp,meta.json}` and `patterns/<slug>/{pattern.svg,meta.json}`.
  Private keys: `tmp/<uuid>/<file>` + `tmp/<uuid>/quota.json`, `users/<uuid>/uploads/<file>`,
  `users/<uuid>/designs/<design>/thumbnail.webp`, `licences/<fonts|photos>/<slug>/<file>.pdf`. The old `uploads/` and
  `saved/` prefixes are gone; `asset-keys.ts` builds and recognises every one of them.
- `buildPhotoCatalogue` refuses (as an issue) a photo without `photo.<ext>`, `thumb.webp`, a name, a pixel size, a
  licence whose `commercialPrintAllowed === true`, or — when given the private bucket — a licence PDF. Do not relax that
  to "list it anyway": the point is that nothing is sold without the right to print it.
- `{kind}` in the licence shape is a closed list (`LICENCE_KINDS`); `{kind}` in the mockup shapes stays a free slug.
- `editor-svg-shapes.ts` reads a pattern SVG into `EditorShapePath[]` (`viewBox` → 1000 × 1200, translate/scale/matrix
  composed, basic shapes to `d`, stroke widths scaled). Gradients, filters, images, text and rotations are reported as
  issues rather than painted — a shape layer must stay movable, scalable and rotatable.
- The sidebar keeps the nine built-in patterns first and the Lorem Picsum photos (marked `placeholder`) until the first
  licensed photo arrives; `useEditorPhotoLibrary` / `useEditorPatternLibrary` swap them in when the catalogue answers.
- An admin read of `users/…` or `tmp/…` writes `assets: audit admin-read admin=… key=… at=…` (Plan §12.2.6).
- `asset-tmp-sweep.ts` deletes `tmp/` files older than 24 hours in the Worker's hourly pass; it reads `uploadedAt`
  (R2's `uploaded`, else the upload route's metadata) and **keeps** a file it cannot date. `createMemoryAssetStore`
  takes `now` so a test can age a file instead of waiting a day.
- The Photos grid uses `thumbUrl`; the full picture is only fetched when the photo is added.

## Testing pitfalls
- `next start` keeps the port after a rebuild: a stale `next-server` will serve an old build. Kill the process holding port 3000 (`/proc/*/cmdline` contains `next-server`) before restarting, or your CDP probes test stale code.
- The app registers a **service worker** (`/sw.js`). It serves the previous bundle after a rebuild and ignores `Network.setCacheDisabled`, so a browser probe can silently measure old code. Clear `local_storage,service_workers,cache_storage` (`Storage.clearDataForOrigin`) and navigate through `about:blank` before loading `/create` — `Page.navigate` to the URL the page already shows is a same-document no-op. `tests/editor-touch.cjs` now does both.
- A long-lived CDP browser can end up with a detached page target: `Input.dispatchTouchEvent` then produces no events at all and `Page.reload` fails with `Not attached to an active page`. Recreate the target (`PUT /json/new?<url>` after closing the old one) or restart Chromium before concluding that a gesture is broken.
- `next dev` blocks cross-origin `/_next/*` resources requested from `127.0.0.1` (it logs `Blocked cross-origin request to Next.js dev resource /_next/hmr`). The page then renders the server HTML but never hydrates, so clicks, effects, and `useState` do nothing — which looks exactly like a broken feature. Drive CDP probes at `http://localhost:3000` (or add `allowedDevOrigins`).
- When measuring on-screen glyph ink against the transform box, hide `[data-editor-transform-controls="true"]` first; the resize-handle squares otherwise pollute the dark-pixel bbox.
- In CDP drag tests, check the target point is not covered by another panel (e.g. the mockup panel on the right of the canvas). Use `document.elementFromPoint` to confirm.
- `getBoundingClientRect()` on `[aria-label="Move selected layer"]` returns the **axis-aligned** box of a *rotated* rect, so it is legitimately larger than the ink's own AABB. On a rotated layer assert containment only; tightness is only meaningful at rotation 0.
- A phone screenshot is in device pixels when `deviceScaleFactor: 2`, so multiply the CSS rects by `screenshotWidth / window.innerWidth` before comparing them with pixel scans.
- Hide `[data-editor-transform-controls]` in **both** shots of a frame difference, and toggle only the glyph `<text>` elements. Toggling the whole layer group also repaints the Layers-panel thumbnail, and rotating a layer promotes a compositing layer whose anti-aliasing shifts across the entire canvas, either of which swamps the glyph diff.
- Resize handle names are `top-left` / `top-center` / `top-right` / `middle-left` / `middle-right` / `bottom-left` / `bottom-center` / `bottom-right` on `[data-resize-handle]`; there is no `right-center`.
- On a phone the Layers dock is closed, so there are no `aria-pressed` rows to read. Identify the selection from the `[aria-label="Move selected layer"]` box geometry instead.

## Undo snapshots
- `rememberLayerSnapshot()` must be called by every **discrete** layer mutation, or a mis-tap cannot be undone and `Ctrl+Z` silently reverts an older paint instead. The layer-housekeeping paths (add, delete, duplicate, rename, reorder, group, mask add/remove, visibility/lock) each call it; continuous controls (opacity/fill/blend sliders, move/resize/rotate) deliberately do not.
- The stack keeps 30 snapshots (`slice(-29)` plus the new one). Verified in `tests/editor-touch.cjs`: 35 pencil strokes then 40 `Ctrl+Z` presses leave exactly 5 strokes.
- A pencil stroke paints **two** `[data-editor-artwork-stroke="true"]` elements, so count strokes as `elements / 2` when asserting.

## The stored draft is untrusted input
- `readDesignDraftSnapshot` runs every layer through `sanitizeDesignDraftLayers` (`lib/design-draft.ts`).
  Before that, three corrupt drafts white-screened `/create` with "This page couldn't load" until storage
  was cleared: a `null` layer, `strokes: [{ points: "nope" }]`, and `shape.paths: [null]`.
- Rules: a layer needs a non-empty string `id`; a `text` layer needs `text.value` string and a positive
  `fontSize`; a `shape` layer needs at least one path with two usable points; an `image` layer needs
  `image`. Strokes and paths keep only points that are finite **numbers** (`JSON.stringify` turns `NaN`
  into `null`, so `Number(null) === 0` must not sneak a point through). An unknown `kind` from an older
  build is treated as `artwork`, and a layer that paints nothing is kept as the editor's blank layer.
- `designLayersHaveArtwork` also tolerates a `null` entry, because the product page feeds it the draft.

## Drawing with no layer
- `startArtworkStroke` used to `return` silently when no layer was selected or the layer was locked, so a
  design whose layers had all been deleted looked like a broken canvas. It now sets the tools-bar notice
  (`[data-testid="editor-tools-bar"] [role="status"]`): `Add a layer before drawing.` when `layers.length === 0`,
  else `Select an unlocked layer before drawing.` — the wording the Pen tool already used. The notice has no
  auto-clear timer, so a test can read it after the stroke.
- `deleteEditorLayer` has no floor, so the last layer can be deleted; `tests/editor-touch.cjs` covers that
  path (collapse the Layers panel first, or the drag lands on the panel).

## Product page option boxes (`apps/web/src/lib/product-options.ts`)
- The boxes on `/products/[slug]` are the post's own attributes: `getProductOptionGroups(productId)` reads
  `product_attribute_types` → `attribute_types` + `attribute_values`. An unticked attribute has **no** box
  and is not required before Add to Cart; a one-value box opens preselected. Only a product with no rows at
  all falls back to the shop defaults (design-editable) or the size box alone (ready-made).
- `optionKeyForAttributeName` maps the admin's wording to the cart's keys (`Fabric Type` → `material`,
  `MH Cuttings` → `cutting`); any other attribute rides in `CartVariant.extras`, which `variantLabel` and
  `cartItemKey` include, so two print methods never merge into one cart line.
- A ready-made piece (`is_customizable = 'none'` or `sub_brand = 'Nyein'`) hides `Edit Design`, and the
  ready-made note lives in the Product Details tab (`[data-ready-made]`), never in the buying box. Tests pin
  that (`tests/product-options.test.cjs`).
- `SQL/0008_product_options_public_read.sql` grants anon SELECT on `product_attribute_types`; `0004` missed
  it, so the storefront could not read the join table.

## Move tool box selection
- A Move-tool press on **empty canvas** (or empty pasteboard) starts a marquee (`[data-editor-marquee]`), not a drag of the old selection. It selects every visible, unlocked layer whose transformed bounds intersect the box; Shift/Ctrl/Cmd adds to the selection, a tap clears it, and `Ctrl/Cmd+A` selects every visible unlocked layer. Linked layers are selected as a group. Dragging the combined transform box still moves the whole selection.
- The selection box is the union of the selected layers (`boundsForLayerIds`), so one drag moves them all. Press inside the box to drag; press empty canvas to start a new box.

## Layer picking (canvas and pasteboard)
- A press picks the layer under the pointer, then drags it: `hitTestLayerAt` maps the point back through each layer's own move/scale/rotate (top-first, visible only), and `pickLayerAt` selects then calls `beginLayerDrag`.
- The transform box is a **solid** `rect` over the selected layer's whole area, so it also intercepts presses. `startSelectionBoxPress` hit-tests on that press too: a hit on a layer that is not already selected re-picks it, anything else drags the current selection. Without this, any layer sitting under the box could only be selected from the Layers panel.
- Both paths must keep working together. A press on the selection itself has to still drag it, so the box handler only re-picks when `!selectedLayerIds.includes(hitId)`.

## Text layers: downward writing, wrapping, and the ink-hugging box
- `editorTextLines(text)` in `apps/web/src/lib/editor-layers.ts` is the single source of painted lines: it splits on `\n` and then soft-wraps each line to `text.wrapWidth`, breaking at spaces and falling back to `editorTextGraphemes(word)` for a word wider than the limit. Fit is measured on `advance` (not ink `width`) so artwork line breaks match the browser's textarea wrapping.
- The fallback must break between **grapheme clusters**, never per code point. In Myanmar script the vowel signs, medials and the asat attach to the character before them, so `"မြန်မာနိုင်ငံ"` split per code point painted lines that began with `"ာ"` and `"်"` — marks hanging off nothing. `editorTextGraphemes` segments with `Intl.Segmenter` and then merges a cluster that opens with a combining mark back into the previous one, because UAX #29 puts a Myanmar spacing mark such as `"ာ"` (Mc) in its own cluster. Joined emoji (`👨‍👩‍👧‍👦`) also stay whole.
- Verified in Chromium: a 130-code-point Burmese word at the default 110px/880 wrap paints 10 lines of one word each, the lines rejoin to the original string, and no line starts with a combining mark, in all three renderers (canvas, mockup, preview).
- Every renderer must use it: `EditorLayerPreview.tsx` and the inline editor in `EditorCanvas.tsx` both do. Do **not** reintroduce `text.value.split("\n")` — that paints a long line as one unbroken run straight off the canvas.
- New text gets `wrapWidth: DEFAULT_TEXT_WRAP_WIDTH` (880) from `addCanvasTextLayer`. Older layers have no `wrapWidth` and stay unwrapped, so existing artwork is not reflowed.
- The inline editor's `foreignObject` height uses the wrapped line count and its width uses `wrapWidth ?? TEXT_EDIT_BOX_WIDTH`. Sizing from the newline count clipped soft-wrapped lines below the box, which read as "typing stopped working".
- The inline editor is wrapped in `<g transform={editingTextLayerTransform}>` because it is a sibling of the artwork layers and must carry the same move/scale/rotate.
- `editorTextCanvasBounds` composes wrapping with effects (`editorTextPaintPadding`) and decorations (`editorTextDecoration`), so shadows/outlines stay inside the transform box.

## The app (`App/`, Flutter)
- `cd App && flutter test` (39 tests) and `dart analyze` (clean). Flutter 3.50 moved Material out of the
  framework: import `package:material_ui/material_ui.dart`, not `package:flutter/material.dart`.
- The app reads the **same** Supabase catalogue (`products` + `product_price_ranges`, the two-query merge
  from `apps/web/src/lib/products.ts`) and the **same** `/api/delivery/quote`, so nothing is copied and a
  web change shows up in the app. Never add a local product list.
- Build-time config only: `--dart-define=SUPABASE_URL=… --dart-define=SUPABASE_ANON_KEY=… --dart-define=SITE_BASE=…`.
  Without the first two the shop tab says the catalogue is not connected instead of showing an empty shop.
- No order endpoint exists on the site yet; the app keeps the order on the phone and offers its text.
  Do not fake a `POST /api/orders` client until the route exists.
- `App` is an allowed root entry in `tests/repo-layout.test.cjs`; adding another root folder means editing
  that list.
- There is no Android SDK, JDK or Xcode in this workspace, so `flutter build apk/ipa` cannot run here.

## Testing notes (headless CDP pixel checks)
- Measure ink against the **white print canvas only**: the page around it is near-black, so any padding in the screenshot clip is read as ink and inflates the box.
- Load a fresh page per measured layer; leftover layers from an earlier step join the measured ink.
- The editor has no tap-empty-space-to-deselect gesture (it never did), so do not assert it.

## Text ink extents (why italic used to overflow the box)
- `editorTextLineMetrics` reports two horizontal boxes per line: `width`/`advance` (the layout
  box used for wrapping and `text-anchor`) and `inkLeft`/`inkRight` (the paint, relative to the
  line's origin). The Free Transform outline uses the **ink** pair.
- Italic glyphs slant past the layout box, so Chrome reports a positive `actualBoundingBoxLeft`
  and the paint starts left of the anchor. Measuring the advance width alone cut the outline
  through the first glyph. Same for a trailing `letter-spacing`, which adds advance but no ink.
- `editorTextMetrics` unions each line's ink around that line's own origin
  (`-advance`, `-advance/2` or `0` depending on alignment) before taking the min/max. Do not
  substitute `width` for `inkRight` there; that reintroduces the right-hand gap.
- `editorTextPaintPadding` consumes `inkLeft`/`inkWidth`, so effects and decorations keep
  building off the same ink box. Keep it that way or shadows drift off the glyphs.
- Both extents fall back to the advance box when the canvas metrics API is unavailable
  (Node, SSR), and the test stubs deliberately omit `actualBoundingBoxLeft/Right` to cover it.

## Super Admin workspace (`apps/web/src/components/admin`, `apps/web/src/lib/admin-demo-*`)
- **Getting in.** `/admin/login` shows the **preview** form first: it creates a browser-local account
  (`lib/admin-demo-auth.ts`, key `mh-fashion-admin-demo-account-v1`, PBKDF2-free SHA-256 with a salt, session
  `mh-fashion-admin-demo-session-v1` with a 7-day life) and opens the dashboard with no backend. Supabase
  Auth is behind the "Use Supabase Auth instead" toggle. `AdminShell` accepts either session, and its
  `onAuthStateChange` must keep the `!getDemoAdminSession()` guard or Supabase's "no session" event bounces a
  preview admin straight back to the login screen. Sign-out clears both.
- `/admin` is a preview workspace, not a security boundary. The plan keeps public registration
  closed (`/admin/register` does not exist), but `/admin/login` sets up the single browser-local
  demo account when none exists (`needsSetup` in `AdminAuthPanel.tsx`). Without that first-run
  form a fresh browser could never reach `/admin`, because the session gate redirects there.
- Modules, in sidebar order (owner, 2026-12-08): `/admin` (dashboard), `/admin/orders`,
  `/admin/designs`, `/admin/products`, `/admin/pricing` (Options & Prices), `/admin/photos`,
  `/admin/posts`, `/admin/ads`, `/admin/fonts`, `/admin/brushes` (Brush), `/admin/patterns` (Pattern),
  `/admin/settlements`, `/admin/loyalty`, `/admin/customers`, `/admin/promotions`,
  `/admin/reports`, `/admin/messages`, `/admin/settings`. Designs sits under Orders and Options & Prices
  under Products by the owner's order; do not re-alphabetise the list.
- **Inventory is removed** (owner, 2026-12-08: "သူက မလိုဘူး"). The stock numbers themselves stay — they
  live on the price rows (`AdminProductPriceRow.stock`) and are edited in the Price Table, and
  `lib/stock-movement.ts` still runs on payment — but there is no `/admin/inventory` route, no module id and
  no dashboard quick link. Do not restore the screen; a low-stock figure belongs on the price row.
  Every page is a thin server file rendering a `"use client"` component; add new routes to
  `apps/web/public/manus-routes.json` and to the expected list in `tests/guide-http.test.cjs`.
- One store drives them all: `lib/admin-demo-data.ts` (types, seed, pure helpers, localStorage)
  plus `lib/admin-demo-store.ts` (`useAdminDemoData()` over `useSyncExternalStore`,
  `updateAdminData(fn)`). Key: `mh-fashion-admin-demo-data-v1`. Do not give a module its own
  copy of orders or stock — the dashboard, reports and inventory must agree.
- `admin-demo-data.ts` must stay import-free so `tests/admin-demo-data.test.cjs` can transpile it
  and run it under `new Function` (React lives in `admin-demo-store.ts` for that reason).
- Customers are derived from orders (`aggregateCustomers`) rather than stored; there is no
  separate customer record yet, and cancelled/refunded orders count as orders but add no revenue
  (`isSettledOrder`).
- `AdminShell.tsx` owns the sidebar, header and session gate. Its `title` accepts a string or
  `(admin) => string`; the page component itself cannot read a context provided inside the shell,
  so pass a function instead of calling a hook in the page for the admin's name.
- `AdminUi.tsx` holds the shared atoms (`AdminCard`, `AdminButton`, `AdminBadge`, `AdminField`,
  `AdminDrawer`, ...). `AdminInput` is `w-full`, so wrap it in a fixed-width div for compact
  numeric cells instead of adding `w-20` (Tailwind resolves the conflict by stylesheet order).
- Destructive actions are two-step inline (`confirmId` state), not `window.confirm`, so the
  headless CDP probes can drive them.
- Verify with `npm run test:admin-data` (13 tests) and the full `node --test tests/*.test.cjs`
  suite (135 tests, needs a server on port 3000 for `guide-http`). A browser pass means:
  first-run setup on `/admin/login`, advance an order, create a product, `+10` a stock row,
  create a promotion, save settings, add a team member, then reload to confirm persistence.

## Rate limiting (`apps/web/src/lib/rate-limit.ts`)
- `enforceRateLimit(request, bucket, rule)` returns a `429` (`Retry-After`, `{"error":"rate_limited"}`)
  or `null`. Call it at the top of a route handler, **before** reading the body; `clientKey` reads
  `cf-connecting-ip`, then `x-forwarded-for`'s first hop, then `x-real-ip`.
- Budgets in `RATE_LIMITS`: intent 10/min, simulate 20/min, status 120/min, webhook 60/min. The
  expensive create is tightest; the provider callback must tolerate retries, so it is loosest.
- The counter is per worker instance (module memory, swept past 5,000 buckets). A durable limit
  needs KV or a Durable Object; do not describe this one as global.
- `tests/rate-limit.test.cjs` also greps each route to prove the guard sits before the body read.

## Print-sheet QR and the admin deep link
- `orderQrPayload(id)` is `<origin>/admin/orders?order=<encoded id>`, or `MH Fashion order <id>` when
  `NEXT_PUBLIC_SITE_URL` is unset. `qrSvg` draws the modules as one `<path>` with
  `shape-rendering="crispEdges"`; `order-print.ts` renders it as `figure.qr` in the sheet header.
- The `qrcode` package is only reachable from the admin bundle (`order-print.ts` → `AdminOrders`).
- `AdminOrders` opens the drawer from `?order=` in a mount effect (a `useState` initializer would
  disagree with the server render). `AdminShell` forwards the requested URL to
  `/admin/login?next=…`, and `AdminAuthPanel.safeAdminNext()` only accepts `/admin…` paths.
- A drawer only opens for an id that exists in the store; an unknown id leaves the board closed.
- Verified by decoding the generated sheet with jsQR in Chromium (not by eyeballing it).

## Store snapshots and hydration
- `useAdminDemoData` must pass a *separate* cached server snapshot (`readSeedSnapshot`), not
  `readAdminDemoData`: the browser snapshot contains saved orders, so using it for hydration made
  React discard the server HTML and re-render, which appended a second copy of the root layout's
  JSON-LD scripts on `/account`. Symptom to watch for: `document.querySelectorAll('script[type="application/ld+json"]')`
  returning double the server count.

## Storefront E2E (`tests/storefront-e2e.cjs`)
- Needs the production server on 3000 and Chromium with `--remote-debugging-port=9222`; run
  `node tests/storefront-e2e.cjs` (or `node --test`). It clears the browser store first, so the
  order counts are exact and reruns match.
- Seed the cart from a page that is *not* `/checkout` (navigating to the URL already open does not
  remount the cart provider), and clear `sessionStorage["mh-fashion-checkout-key"]` between orders
  or the page shows the previous confirmation instead of the form.
- Test module loaders for `order-print.ts` must resolve `@/…` and pass bare specifiers to `require`,
  and compile with `esModuleInterop: true` (the `qrcode` default import needs it).

## Print quality checks (`apps/web/src/lib/print-quality.ts`)
- `checkDesignQuality` reads a saved `AdminOrderDesign`, so the press sheet, `manifest.json` and the
  archive README all report the same list; `orderQualityIssues` de-duplicates by file name because one
  design can sit on several lines.
- Two checks: a layer whose **rotated** corner box leaves the print area is an `error`, and artwork under
  3 mm on a side or 0.2 cm² in total is a `warning`. Do not raise the tiny threshold back to 5 mm — a
  5 mm wordmark prints fine and the demo orders flagged it as a false positive.
- The box is computed the way `designLayerSvg` draws it: `x/y` is the top-left of the unrotated box and
  rotation happens about the box centre, so a rotated layer can reach past its unrotated box.
- A low-resolution photo warning is **not** possible yet: `AdminDesignLayer` stores no pixel size, so the
  editor's save path would have to carry it (that touches `/create` and needs owner approval).

## Guide page (`apps/web/src/components/guide/GuideCard.tsx`, `app/guide/page.tsx`)
- A guide card is a **square product tile**: `aspect-square`, `rounded-xl border border-border
  bg-bg-surface p-1.5 sm:p-2.5`, cover with the category pill and read time, a two-line title, one meta
  row. The grid is the product grid (`grid-cols-2 sm:grid-cols-3 xl:grid-cols-4`). The old
  `aspect-[1.9/1]` cover band plus excerpt made every card twice the height of a product card; do not
  bring either back. `tests/guide-card.test.cjs` fails if you do.
- Guide copy must describe the code that works. The editor's Save and Buy boxes are **disabled**
  (`EditorHeaderBar2`), so the editor article says the draft saves in the browser and the order is placed
  from the product page. Do not write "planned" articles: `editor-guide` replaced
  `the-planned-editor-flow` for that reason, and the article banner now reads "Where a feature is still
  being built, this article says so".
- The Editor Guide is linked from the guide menu box (desktop nav row) and the phone shortcut row as its
  second chip, both marked `data-guide-editor`. Because that link is on every guide page, the HTTP test
  strips those anchors before counting article links; a new always-visible `/guide/...` link needs the
  same treatment or the category-filter assertions break.
- The guide hero is deliberately short (`min-h-[96px] sm:min-h-[124px] lg:min-h-[132px]`). Do not raise it
  back to the old 196px/`text-5xl` banner; `tests/guide-card.test.cjs` fails if you do.

## Checkout address memory (`apps/web/src/lib/delivery-address.ts`)
- There are still no server-side customer accounts (`lib/my-orders.ts` says so), so the delivery address
  is remembered per device in `mh-fashion-delivery-address-v1`. `CheckoutClient.tsx` hydrates from
  `readSavedAddress()`, else from `lastOrderAddress(data.orders)`, and re-saves after a successful order.
- When an address is on file the five fields are replaced by `[data-checkout-saved-address]`; the
  `Change` button (`[data-checkout-address-change]`) opens them prefilled and
  `[data-checkout-address-cancel]` restores the card.
- `tests/storefront-e2e.cjs` must keep clicking `[data-checkout-address-change]` inside `fillCheckout`,
  and its `resetBrowser` must clear the address key, or the second checkout in a run has no fields to fill.

## `/mh-fashion` category row
- The category strip is icon-only on purpose (owner request 2026-11-21): six 44px round buttons, active one
  filled with `bg-accent`. Do not bring back the labels or the old 48/22/9/7/6/4 counts — they were static
  and disagreed with the product count on the page. Each link keeps `aria-label`, `title` and
  `data-category`; `tests/storefront-e2e.cjs` fails if the row renders text.

## Admin: Ads module and the Jersey tab
- An ad is **media only**: `AdminAd` has `mediaType` ("image" | "video"), `mediaUrl`, `posterUrl`, `alt`,
  optional `href` and the run window — no headline/body/button (owner, 2026-11-21). The model and
  `createSeedAds()` (empty) live in `admin-demo-data.ts`, which stays import-free so tests can load it alone;
  older headline-based ads are filtered out on read.
- `lib/admin-ads.ts` holds the rules (`adStatus`, `activeAdFor`, `adDraftFrom`, `validateAdDraft`,
  `adFromDraft`, `upsertAd` / `toggleAd` / `removeAd`, `readImageFile`). `activeAdFor(ads, slot)` is the single
  "what shows now" answer — the storefront must never re-implement it.
- `AdminAds.tsx` writes through `updateAdminData`. Photos may be a `/path`, an `https://` URL or a picked file
  (≤ 900 KB → data URL); videos must be a URL (a data URL would blow up localStorage), with an optional poster.
- Storefront: `lib/storefront-ads.ts` reads only `ads` from `mh-fashion-admin-demo-data-v1` (it never seeds the
  demo store) and `components/AdSlotBanner.tsx` renders `<img>` or `<video autoplay muted loop playsinline>`,
  wrapping in a link only when `href` is set. `app/page.tsx` wraps the green hero in
  `<AdSlotBanner slot="home-hero" variant="hero">` as the fallback and mounts `<AdSlotBanner slot="home-strip" />`
  under the category row. Both banners use `object-cover`, so artwork must keep its subject centred.
- Jersey mapping is a **Posts tab**, not a sidebar entry: `AdminJersey.tsx` exports `AdminJerseyPanel`
  (body only) and `AdminPosts.tsx` renders it for `tab === "jersey"`, reading `?tab=` via `useSearchParams`
  (`app/admin/posts/page.tsx` wraps `AdminPosts` in `Suspense`). `/admin/jersey` only redirects.
- `tests/admin-ads.test.cjs` and `tests/admin-jersey.test.cjs` guard both contracts (including that the sidebar
  has no `id: "jersey"` entry); `tests/storefront-e2e.cjs` seeds a live hero ad and checks replace + restore.
- Short animations ride on the photo path: an animated GIF/WebP loops natively in `<img>`, so no video or R2 is
  needed (a 6-frame 1600x600 banner GIF is ~19 KB). `looksAnimatedMedia` / `adMediaKind` in `lib/admin-ads.ts`
  are the only label logic ("GIF" in the table, "animated photo" in the preview) — the storefront never
  special-cases animation, and `validateAdDraft` still refuses a `data:` URL for `mediaType: "video"`.
- `AdminAd.fit` ("cover" | "contain") decides cropping. `cover` fills the slot box (`object-cover`, fixed
  min-height/aspect); `contain` renders the media at its own aspect (`block h-auto w-full`) and the banner drops
  the fixed box entirely, so no crop and no letterbox bands. Use `contain` for ready-made leaderboards
  (728x90) and `cover` for artwork drawn at the slot size. The banner exposes `data-ad-fit` for tests.
- Banner places are a registry, not a hard-coded union: `AD_SLOTS` in `lib/admin-demo-data.ts` (import-free)
  holds `{ id, label, page, where, size }` and `AdSlotId = (typeof AD_SLOTS)[number]["id"]`. Add a place by
  adding an entry **and** mounting `<AdSlotBanner slot="<id>" />` on the page; the admin board is generated from
  the array, so it needs no change. Current places: `home-hero`, `home-strip`, `home-lower` (`/`), `new-top`
  (`/new`), `products-top` (`/products`), `guide-top` (`/guide`).
- `/admin/ads` is a slot board (`data-ad-slot-row={slot.id}`), one row per place, with Change/Pause/Clear in
  place and Add banner on empty rows. It edits `adForSlot()` (live → next scheduled → newest); the storefront
  must keep using `activeAdFor()` so a scheduled banner cannot leak.
- A place holds many banners. `adsForSlot()` = everything filed there (the board edits this, so paused and
  scheduled banners stay reachable); `liveAdsFor()` = enabled and inside its dates, oldest first; `adForMoment()`
  picks the one on screen. With several live banners the turn index is `floor(now / period) % live.length`, a
  function of the clock only — do not replace it with a client-side counter, or a reload restarts the cycle and
  two visitors disagree.
- The turn length is `data.adsRotationSeconds` (default 8, clamped 2-120), set from the Ads screen. The storefront
  hook re-reads the store on `storage` and sleeps until the next turn boundary, so a place with one banner does
  no periodic work.
- Editor Adjustments additions (2026-11-21): `Arrange` aligns the **painted** box, not the raw bounds —
  `placedLayerBounds` composes offset/scale/rotation and `arrangeLayerOffset` returns a new canvas offset.
  Alignment must stay offset-only: writing it into the layer's own geometry moves the artwork inside its
  transform. `Text styles` are effect stacks only (`EDITOR_TEXT_STYLES` + `textStyleEffects`), so the text
  stays editable. The photo `Frame` (corner radius + border) is drawn *inside* the image box on purpose —
  a centred stroke would paint outside the transform outline.

## Tool Options boxes (`apps/web/src/components/EditorAdjustmentsPanel.tsx`)
- Every tool has a box in the Adjustments panel (`Tool Options · <tool>`): brush/pencil settings, eraser
  settings + nib presets, pen width/cap, Text tool defaults, Shape preset grid, Move nudge pad, Gradient
  shape/preset/reverse. Hand and Remove BG still show a hint only.
- `EditorToolOptions` carries `text` (`EditorTextToolSettings`); `addCanvasTextLayer` writes those defaults
  into a new text layer (size, family, weight, alignment, letter spacing, colour, where `color: null` means
  "follow the toolbar foreground"). Existing text layers keep their own font and colour.
- `updateToolOptions` merges **each** tool group (`{ ...current.text, ...patch.text }`). The panel sends one
  field per change, so omitting the group from the merge silently resets every other field to the default —
  that is exactly how the Text box lost the size/colour that had just been picked.
- `EDITOR_ERASER_PRESETS` (Soft/Hard/Block/Fine) are patches of eraser settings, and `EDITOR_TOOL_OPTIONS_DEFAULT`
  is the reset target for the brush/pencil reset button.
- `EditorGradientToolSettings.reverse` flips the preset stops (`100 - offset`) in `editorGradientFromToolSettings`;
  the stops are re-sorted by `normalizeEditorGradient`, so the ramp is mirrored, not reordered by hand.
- `OptionGroup` wraps (`flex-wrap`) and grows to `min-h-11` under `pointer:coarse`; the preset chips, nudge
  step chips and the Toolbar colour button do the same. Verified at 390x844 touch: panel 256 px, no horizontal
  overflow, no sub-44 px target except the shared 28 px colour swatches and the pre-existing "Clear erasures"
  button.
- The Move box's nudge writes `canvasLayerTransforms` only (`nudgeSelectedLayer`), so it moves the layer on the
  canvas without touching the artwork inside its own transform; measured 50 units = 15 px on a 300 px canvas.

## Text effects and style previews (`EditorLayerPreview.tsx`, `EditorAdjustmentsPanel.tsx`)
- `EditorTextArtwork({ text, idPrefix })` is the single text renderer: `EditorLayerPreview` and the
  Adjustments style tiles both call it. A tile that re-draws an effect by hand (CSS `text-shadow` and the
  like) drifts from the canvas — that is why the old "Aa" swatch showed a shadow the canvas never painted.
- `EditorTextEffectKind` now includes `blur` (a soft copy behind the glyphs) and `gradient` (a two-colour
  fill, `color` → `color2`, painted **after** the base text so it is visible). The gradient copies are
  emitted next to the stripe copies, after `drawText("base-text")`; move them before it and the fill hides.
- `editorTextPaintPadding` must mirror that: a `blur` grows the box by `blur * 3` on all sides, a `gradient`
  grows it by nothing (it paints the ink, not past it). Forgetting the blur crops the transform box through
  the halo; adding spread for the gradient leaves a gap around the glyphs.
- `EDITOR_TEXT_STYLES` is 16 presets. `tests/editor-arrange.test.cjs` pins the exact id list and the known
  kinds, so adding a preset means updating that assertion (and a gradient preset needs a `color2`).
- The panel tracks `appliedStyle` for the pressed tile; `replaceEffectStack(effects, keepStyle)` clears it
  unless the caller is `applyTextStyle`, so editing any field un-highlights the preset.
- `NibPreview` draws a row of six dabs from size/tip/angle/roundness/softness/opacity/scatter. Preset chips
  floor the opacity at 0.5, or the airbrush (30%) chip reads as empty. Shape presets use
  `createEditorShapePaths` in a 100-unit viewBox, so the icon is the path the tool draws.
- Only one Adjustments section is open at a time (`openSection`), so a scripted check has to click the
  "Tool Options · <tool>" header before looking for the box's groups.

## Effects gallery and the removed Arrange box (`EditorAdjustmentsPanel.tsx`)
- The Adjustments panel has **no Arrange section** (removed at the owner's request; Kittl places layers with
  the canvas handles). `arrangeSelectedLayer`, `onArrange` and `arrangeLayerOffset` are gone from
  `EditorCanvas.tsx`; `arrangeLayerOffset`/`EDITOR_ARRANGE_*` still exist in `editor-layers.ts` for the
  library tests. `tests/editor-arrange.test.cjs` asserts the panel has no Arrange box, so re-adding one
  fails a test on purpose.
- Effects are listed as pictures: `EffectTile` paints `EditorTextArtwork` with a one-effect sample, and each
  stack row carries its own thumbnail. A new kind needs a default in `effectSample`/`EffectTile` or its tile
  renders as plain text.
- Two more kinds exist: `pattern` (dots/grid/checker, motif in `color`, backdrop in `color2`, `distance` is
  the tile size, `width` the grid line) and `hollow` (the base glyphs paint as an outline instead of a fill,
  so `EditorTextArtwork` swaps the base text's `fill`/`stroke` when a hollow effect is enabled).
- `editorTextPaintPadding` follows them: a `pattern` paints the ink and adds nothing; a `hollow` strokes
  `width / 2` outside the ink, so the box grows or the outline is cropped.
- The stack row is 198 px wide: a 24 px thumbnail, a name and three 24 px buttons only just fit. Growing the
  buttons back to 32 px truncates the name to "Patt…". The coarse-pointer rule still restores 40 px targets.
- Warp tiles (`TextTransformTile`) render `EditorTextArtwork` with `textTransform`, so Plain/Arch/Wave show
  the real matrix. `circle` was dropped from the UI because `editorTextPresetMatrix` returns identity for it
  — the old tile drew a CSS ring around text the canvas never bent.

## 3D text materials (`EditorLayerPreview.tsx`, `editor-layers.ts`)
- A 3D look is a stack, not a kind: a shaded `extrude` for the side, a `bevel` for the lit/shaded edges, a
  `gradient` for the face and often a `gloss` on top. `Gold`, `Chrome 3D`, `Ice`, `Lava`, `Balloon`, `Jelly`,
  `Wood`, `Marble`, `LED`, `Comic 3D` and `Isometric` (shelf `3D`) are built that way; the owner pointed at
  Vecteezy's 3D text PSD catalogue as the reference.
- `extrude` takes `color` (near the face) and `color2` (far end); `mixEditorColors` ramps the copies so the
  side shades instead of staying one flat slab. Do not paint every copy in `color` again — that was the
  "stacked paper" look.
- `bevel` paints a lit copy at `(-w, -w)` in `color2` and a shaded copy at `(+w, +w)` in `color`; its padding
  must `grow()` on **both** diagonals, or the lit edge is cropped.
- `gloss` is a `<rect>` filled with a top-down white ramp and clipped to a `<clipPath>` built from the same
  text, so it can only paint inside the glyphs. It adds no padding.
- Style presets carry `group` (`Classic` / `Fill` / `3D`) and the gallery renders one shelf per group; the ids
  must stay unique — the older layered-metal `chrome` and the new `chrome-3d` material are different looks.

## Flip, hover linking, and drawing-tool hit targets (`EditorCanvas.tsx`)
- `flipLayerPlacement(placement, axis, centre)` in `lib/editor-transform.ts` mirrors a layer about a line
  through the selection centre. A negative scale alone would flip each layer about its **own** centre, so a
  multi-layer selection flipped in place instead of as one picture: the offset is reflected too, and the
  rotation is negated so a turned layer's ink mirrors rather than spins. The toolbar buttons
  (`Flip horizontal` / `Flip vertical`) drive it and it renders as `scale(-1 1)` / `scale(1 -1)` on the
  layer group.
- Hovering the canvas draws `[data-editor-hover-outline]` (dashed) for the layer under the pointer and the
  matching Layers row gets `data-layer-hovered="true"` plus a 1px inset ring. Hover never changes the
  selection: `hoveredLayerId` is separate state from `selectedLayerIds`.
- Resize and rotate handles take presses only when the Move tool is active
  (`pointerEvents={moveEnabled ? "auto" : "none"}`). They used to sit above the pasteboard for every tool, so
  a pencil stroke that started inside a handle's hit circle resized the layer instead of painting.

## Test harness notes (`tests/editor-touch.cjs`, `tests/canvas-shell.test.cjs`)
- The Edit sidebar is `#editor-edit-sidebar`, its `aria-label` is `<Section> editor sidebar`, and on a phone
  it opens in two steps: `Expand Edit sidebar` shows the rail (`aside[aria-label="Edit sidebar rail"]`,
  buttons labelled `Open <Section> in Edit sidebar`), then a rail button opens the panel. The panel is
  `min(17rem, 86vw)` wide, so 272px at 390 — not the old 224px cap.
- Editor Header Bar 2 has ten boxes: Product, Print Method, Fabric Type, Knit Structure, MH Cuttings, GSM,
  Color, Size, Save, Buy. Phone: 112x44; desktop: 112x28 capsules with radius 9999. Only the Color box has no
  accent fill (`rgba(0,0,0,0)` + accent text), so look up its index by name instead of assuming index 2.
- Freehand strokes render as `<g data-editor-artwork-stroke="true">` (round brush dabs are circles), not
  `<path>`. Query `[data-editor-artwork-stroke="true"]`, and read the mockup's move transform from
  `svg[role="group"] g g` — the outer `<g>` is the print-area clip and never carries a transform.
- The default tool is `pen`, which only drops anchors; tests that need a stroke must click `Pencil tool`
  first. A desktop mouse stroke also needs it.
- Under CDP touch emulation a mostly **vertical** finger drag on the print canvas is claimed as a viewport pan
  (`touch-pan-y` on `[aria-label="Editor viewport"]`), which cancels the stroke: the same drag with mouse
  events paints fine. Tests stroke mostly horizontally (`strokeCanvas()`).
- Current price table: T-Shirt + 160 GSM + XL = 28,000 Ks; GSM 240 = 31,500; GSM 240 + 3XL = 33,500.

## Keyboard undo/redo and image print quality
- `lib/editor-shortcuts.ts` owns the key matrix: `Ctrl/Cmd+Z` undo, `Ctrl+Shift+Z`, `Cmd+Shift+Z` and
  `Ctrl+Y` redo, `Cmd+Y` untouched. A focused text field (input, textarea, select, contenteditable,
  `role="textbox"`) returns `null`, so typing keeps the browser's own undo. A key that is not a Latin
  letter falls back to `event.code` (`KeyZ`), which is what makes a Myanmar layout work.
- `EditorCanvas` binds it through `historyKeyHandlerRef`, rebuilt every render, so the handler always sees
  the current undo/redo stacks without re-adding a listener on every layer change.
- `lib/editor-image-ppi.ts`: ppi = 300 × the photo's own pixels ÷ (box units × 4.5), lower axis wins.
  `EditorImageContent.sourceWidth/sourceHeight` are written by the upload path; a layer without them
  reports `null` and shows no badge rather than a guess.
- CDP resize probes must click `button[aria-label="Move"]` first: with a drawing tool active the transform
  handles carry `pointerEvents="none"`, so a press at a handle paints instead of resizing. The tool button
  label is "Move", not "Move tool".

## Shape Builder geometry (`apps/web/src/lib/editor-path-boolean.ts`)
- The builder flattens every path into closed rings, splits both sides where they cross, keeps each piece
  by the side it falls on, then chains the kept pieces back into rings. `applyEditorShapeBuilderOperation`
  folds all paths on the layer (first path is the base for subtract) into one path.
- Endpoints are merged to a canonical point (0.01 unit) **before** chaining: a crossing is computed once
  from each edge and the two results differ in the last bits, so an exact-key chain walk silently drops
  the ring and the operation looks like a no-op with fractional canvas coordinates.
- Rings are oriented by nesting depth (even depth one way, odd the other) so holes cut correctly under the
  nonzero fill rule. An empty result is reported as `""` and the caller keeps the original artwork.
- Test loaders now go through `tests/helpers/load-ts-module.cjs`, which evaluates sibling `.ts` imports, so
  a lib may import another lib. Do not go back to a bare `new Function("module", "exports", ...)` loader.
- A CDP check of the builder must draw the second shape starting **outside** the first shape's transform
  box: a press inside the box drags the selection instead of starting a new shape. The Shape Builder
  section of the Adjustment box is collapsed until its header is clicked.

## Myanmar typography and translated labels in server pages
- `apps/web/src/components/T.tsx` renders a translated label inside a server component (English on the server,
  the chosen language on mount). Use it for page copy; use `t()` directly inside client components.
- `SearchField` (the `type="search"` input, Esc clears it) and `SearchTabs` (the three result tabs + the
  group-empty note) are client components for exactly that reason; the page still holds `data-search-form`,
  `data-search-results` and `data-search-empty`.
- Noto Sans Myanmar reports a **2.17em** font line box (Latin: 1.42em). A Tailwind `text-xs` line height makes two
  Burmese lines collide, so `globals.css` has `html[lang="my"] :is(p, li, h1…h6, a, span, button, …) { line-height: 2.1 }`.
  It names elements on purpose: a single utility class (`.text-xs`) would otherwise win. `LocaleProvider` sets
  `<html lang>`, so Latin text is untouched.
- The Tailwind `fontFamily.sans` stack names `Noto Sans Myanmar`, `Myanmar Sangam MN`, `Myanmar Text`, `Padauk`,
  `Pyidaungsu` after the Latin faces. Without one of them a device paints every Burmese label as empty boxes.
- `tests/myanmar-typography.test.cjs` checks the rule, the font stack, that every English key has a Myanmar
  entry, and that no Myanmar entry is still the English text (`nav.mhFashion`, `nav.singular`, `nav.nyein` are
  the allowed brand-name exceptions). The dictionary is complete as of 2026-11-21.
- A key can exist while the component still prints its own English (the account settings panel did). Grep the
  long dictionary values inside `src/**/*.tsx` when adding a screen; only the guide's pre-hydration `fallback=`
  props are meant to stay English.
- Screenshots in this container need `fonts-noto-core` installed (it is not there by default), or every Burmese
  glyph is tofu and you cannot judge the layout.

## Storefront copy must come from the dictionary
- A complete dictionary does not mean a translated site: `app/page.tsx` (hero, both strips, both promo cards), the cart header, the guide banner, the phone drawer, the `NEW` badge and the category chips each held their own English copy while `home.*` / `nav.*` keys existed or were easy to add. All of it reads `T`/`t()` now.
- `MobileNav`'s link arrays carry `labelKey`, not `label`; `LinkRow` translates. Do not put English strings back into those arrays.
- `CategoryRow` is a client component that looks up `category.<slug>` and falls back to the catalogue name for unknown slugs, so admin-added chips keep working untranslated.
- Guide **articles** (titles, excerpts, bodies, category names) are `guide_posts` / `guide_categories` rows from `lib/guide-starter.ts` — editorial content, still English by design. The chrome around them is translated.
- `tests/admin-ads.test.cjs` asserts the hero copy is `home.heroTitle1` in the dictionary; keep the assertion in sync when that markup changes.
- Localization sweeps: `/account` (sentences switch on `const my = locale === "my"` because they interpolate values; `AccountOrderCard` calls `useI18n()` itself), `/wishlist`, `/products`, `/checkout`, `/popular`, `/new`, `/collections` (tiles carry `nameKey`/`detailKey`), `/mh-fashion` (`shop.*`, `mh.*`, `labelKey`), `/nyein` (`nyein.*`), `/products/[slug]` + `ProductDetailClient` (`product.*`), `/guide/[slug]` (`guide.*`), `/offline`, `error.tsx`, `guide/error.tsx`.
- `global-error.tsx` must stay English: it replaces the root layout, so `LocaleProvider` is absent and `useI18n()` throws. Never put `<T>` in it. A `placeholder` also cannot take `<T>` — it needs a string.
- `apps/web/src/app/account/page.tsx` keeps a local `COPY = { en, my }`; new blocks must be added to both languages or switched on `locale`, never hard-coded.
- When a test asserts an English string that has moved into `i18n.tsx` (e.g. `tests/nyein-page.test.cjs`, `tests/product-trust-row.test.cjs`), assert the key in the page plus the text in the dictionary, not the old literal in the page.
- `/about` and `/faq` copy lives in `INFO_PAGES` (`apps/web/src/lib/storefront-info.ts`), not in JSX. Add the Myanmar version to `INFO_PAGES_MY`; `InfoPage` picks it when `locale === "my"` and falls back to English otherwise. Legal pages (`privacy`, `terms`, `cookie-policy`, `shipping`, `returns`) stay English until the owner signs the drafts off.
- `InfoPage` is a client component, so `infoPageMetadata` lives in `lib/storefront-info.ts`. Exporting it from the component makes `next build` fail for every info page with "Attempted to call infoPageMetadata() from the server but infoPageMetadata is on the client".
- `ContactForm` and `/contact` are fully translated; the topic array carries `labelKey`, and the confirmation sentence interpolates `{id}`/`{email}` with `.replace()` at the call site.
- Screenshots of Burmese text need a Myanmar font in the container: `~/.local/share/fonts/NotoSansMyanmar.ttf` + `fc-cache -f`. Without it every glyph is a tofu box even when the markup is correct; trust `textContent` and the `scrollWidth - innerWidth` number instead.
- `/shipping`, `/returns` and `/size-guide` are translated in `INFO_PAGES_MY`; `/privacy`, `/terms` and `/cookie-policy` stay English until the owner signs the drafts off. Insert new Myanmar blocks into `INFO_PAGES_MY`, not `INFO_PAGES` — TypeScript catches it as a duplicate key.
- Posting a product: category (select) + tags (comma separated, `parseProductTags`, max 10, 24 chars each) in `AdminProducts.tsx`. The shop search must keep reading them: `searchCatalog` in `lib/products.ts` selects `tags`, adds them to the ranked text and retries without the column on a 42703. Migration `SQL/0009_search_text.sql` already folds `tags` and `product_type` into `search_text`. The admin still saves to the demo store, so a posted product is not in the shop catalogue until an admin→Supabase write path exists.
- Designs **are** a module now (owner, 2026-12-08): `/admin/designs` lists the library, hides/restores a design and files a takedown (`recordDesignTakedown`, which never touches orders). The artwork itself still ships with the product (`designName` + `designSvgUrl` in `AdminProducts.tsx`), and `/search` still has products and guides only. `MH_DESIGN_LIBRARY` is still the editor's starter-template picker — do not remove it with the catalogue surfaces. `readAdminDemoData` backfills `designName`/`tags` on stored rows and must keep the mapped `products` in the cache object.
- The search answer is product cards only: no kicker/title/count sentence/tabs above the grid, and the query is never echoed (`apps/web/src/app/search/page.tsx`). `SearchTabs.tsx` is deleted; `SEARCH_CAPS = { products: 40 }`; `?type=` is ignored. Guides stay reachable through the header suggestion dropdown.
- The admin footer is a fixed 32px bar (`data-admin-footer` in `AdminShell.tsx`) and the sidebar is `fixed top-[64px] bottom-[32px]` so it stops at the bar. `CopyrightBar` returns null under `/admin` — only one copyright bar per screen. `<main>` keeps `pb-14` to clear the bar.
- Language switch must not resize a control: `globals.css` keeps Myanmar prose at `line-height: 2.1` but controls (`a, span, label, button, input, select`, via `:where()`) at `1.5`, and the chrome carries fixed heights (header pill `h-14`, search `h-[30px]`, pills 22px, badges `h-5`, app links `h-6`, phone tab bar `h-[60px]`/items `h-[52px]`, CTAs `h-6..h-10`, menu rows `h-[42px]`/`h-[52px]` with a truncating label). Verify by measuring `getBoundingClientRect()` of controls in EN and MM at 1440x900 and 390x844 — heights must match; widths follow the label, and content blocks (hero, promo tiles) still grow with the copy.
- The admin sidebar is the same white panel as the header bar (`bg-white`, `border-r border-[#e8ebef]`) and holds the navigation only — no promo card, no account row. The account and its single sign-out control live in the header bar; a test in `tests/admin-sidebar-colour.test.cjs` asserts there is exactly one of each in `AdminShell.tsx`.
- The customer `/account` dashboard has no wallet balance card: there is no top-up, so a balance would be a fake number. Its stat row is Total Orders / My Points / Wishlist on `xl:grid-cols-3`; `tests/account-orders.test.cjs` pins that the wallet does not come back. KBZPay / Wave Pay / AYA Pay are checkout payment methods only.
- A language switch must not resize a box. Banners carry `data-hero` with a fixed height per breakpoint, always the guide banner height (`h-[206px] sm:h-[250px] lg:h-[267px]`), and a Myanmar headline scale (`html[lang="my"] [data-hero] h1` at 16/20/24px, `<br>` hidden, copy column 84/66/52%) — Burmese needs a 2.1em line box, so the headline shrinks instead of the banner growing. Tiles/cards take the taller (Burmese) measure as `min-h`; `data-tight-line` keeps the Latin 1.5 line box for one-line bars and link lists; CTA pills carry a `min-w` for their wider Burmese label. Verify by dumping every painted box per route in both locales at 1440x900 and 390x844 and diffing width/height; only text containers (page titles) may differ.

## One price screen, and what feeds it (`apps/web/src/lib/pricing-variants.ts`)
- `/admin/pricing` **is** the price screen (`AdminOptionsPricing`), labelled "Options & Prices" in the nav and
  in `ADMIN_MODULES`. `/admin/price-table` only forwards to it. `lib/price-table.ts` stays because
  `AdminProducts` reads `templatePrices` / `draftWithTablePrice` from it when posting.
- `syncPostPricing(data, post)` seeds published posts into the table: one row per stocked size carrying
  the post's MMK and a **null USD**. It skips any variant that already has a stored row, so a re-publish
  never overwrites an owner's price; a Draft returns the data untouched.
- Posts carry `productId` (`AdminTshirtPost` / `AdminTshirtPostDraft`); the editor's `data-post-product`
  select sets it and enables exactly `productAttributeKeys(data, product)`. `tshirtPostFromDraft` adds
  `productId` only when set, otherwise the round-trip equality test breaks on `{ productId: undefined }`.
- `createSeedAttributeChain` returns `[...TSHIRT_POST_ATTRIBUTES, ...CATEGORY_POST_ATTRIBUTES]` with every
  attribute **enabled**: a phone cover, cup or tote is priced from the same chain. Which attributes a
  product prices still comes from `productPricingAttributes` / the size default, and a new post starts
  on `DEFAULT_TSHIRT_DRAFT_ATTRIBUTES`.
- Shop side: `variant-price.ts` (`findVariant`, `variantIsSellable`, `variantNotice`) reads
  `Product.variants`, loaded by `getProductVariants` from the SQL function `product_variant_prices`.
  `formatPrice`/`pickPrice` in `currency-context.tsx` choose a stored column; converting with
  `exchangeRate` is the regression the owner rejected.
- Sales: `applyVariantStockForOrder(data, orderId, "take" | "restore")` stamps the order
  (`variantStockConsumedAt` / `variantStockRestoredAt`) and is called from `syncStockWithStage`.
- Tests: `tests/pricing-connections.test.cjs`. Its loader needs `jsx: ts.JsxEmit.React` to import
  `currency-context.tsx`, and `createAdminDemoData` wants a `Date`, not a string.

## Attribute packs and category presets (`apps/web/src/lib/admin-demo-data.ts`)
- `AdminProductCategory` is T-Shirt, Kids T-Shirt, Hoodie, Polo, Jersey, Cap, Cup, Accessory. A kids'
  tee stocks `KIDS_SIZES` (1-2Y … 13-14Y); a cup stocks `One size`.
- `CATEGORY_POST_ATTRIBUTES` holds the non-T-shirt packs: phone (Brand/Model/Case Type/MagSafe), cup
  (Type/Capacity/Lid Type), bag (Size/Type/Material), football (Kit Type/Jersey Print/Sleeve Patch),
  kids (Age Band/Pack) and cap (Cap Style). `attributePackLabel(key)` maps a key back to its pack, and
  both Attribute Management screens render one heading row (`data-attribute-pack`) per pack.
- `SPEC_PRESETS` + `specPresetForProduct` decide what a product starts out pricing; the accessories
  share category `Accessory`, so the name ("Phone Cover" vs "Tote Bag") breaks the tie. The seed stores
  the preset in `productPricingAttributes`, and the Pricing screen's `data-pricing-preset` button
  re-applies it in one click.
- The seed stores one `productPrices` row per preset combination carrying **both** currencies. A
  category with no `seedUsdForCategory` entry seeds null USD and every variant reads Missing price —
  add the category there when adding a category.
- `price-table.ts#productPriceRows` prefers the row whose only option is `size`, so the per-type sheet
  keeps one figure per size even when the product stores many specs.
- Verified in Chromium from a cleared demo store: 9 types on the Price Table, kids/football/phone/cup/
  bag/cap presets ticking the right chips, 6 pack headings over 25 attributes.

## Customer records and passwords (`apps/web/src/lib/customer-accounts.ts`, `AdminCustomers.tsx`)
- `AdminDemoData.customerAccounts` holds one `AdminCustomerAccount` per order email. `password` is
  `{ salt, hash, iterations } | null` — PBKDF2-SHA256 at 210 000 iterations, 16-byte salt, constant-time
  compare. Never render `password.hash` / `password.salt`; the UI shows only the state and the date.
- The drawer is the only place a password is typed: `data-customer-password-input` /
  `-confirm` / `-generate` / `-must-change` / `-block`, and the one-time plaintext lives in
  `data-customer-password-issued`. A set password is cleared from the fields and never persisted.
- `passwordIssues` is the policy (8+, letter, number, not common, not the name or email);
  `canCustomerSignIn` = active **and** has a password. `applyCustomerPassword` throws on an unknown
  email so a typo cannot mint an account.
- `normalizeCustomerAccounts` runs on load: it adds accounts for new order emails, keeps saved
  passwords, and drops a malformed hash. Do not "fix" a saved password by hashing the hash.
- Browser caveat: clearing `localStorage` also drops the demo admin session — the verify scripts reseed
  `mh-fashion-admin-demo-session-v1` or the page bounces to `/admin/login`.

## Customer sign-in and self-service password (`lib/customer-session.ts`, `components/account/AccountPasswordPanel.tsx`)
- Session lives in `mh-fashion-customer-session-v1` with a 12-hour life. `readCustomerSession` treats a
  missing/expired/malformed entry as signed out (and deletes it). No session → `changeOwnPassword`
  returns `signed-out` before touching an account; that guard is in the library, not the JSX.
- `signInCustomer` refuses `blocked` and `no-password` before comparing the hash, so a blocked customer
  cannot log in even with the right password; `SIGN_IN_MESSAGE` is the wording shown.
- A change requires the current password, matching new entries, `passwordIssues` policy, and a new
  value different from the current one; attribution is `<name> (self)`.
- The panel is mounted in Account Settings (`<AccountPasswordPanel my={my} />`). Signed out it renders
  no change fields at all, only `data-account-signin-*`.
- Both the admin drawer and this panel write `customerAccounts` in the browser store; there is still no
  server table, so accounts do not sync across devices yet. Say so rather than implying otherwise.
- Editing the admin tick: `savePassword` passes `mustChangePassword: account.mustChangePassword`; a
  hard-coded `false` silently discarded the "Change at next sign-in" tick (fixed 2026-11-21).

## Posts: every category, grouped, with bilingual tags (`AdminPosts.tsx`, `admin-demo-data.ts`)
> **Superseded 2026-12-08** by "Posts = Guide posts only" above. The board, the category filter and the
> product-post drawer no longer exist. The tag rules (`postTagErrors`, `POST_TAG_LIMIT`) still serve the
> guide editor, and `AdminTshirtPost` stays as data.
- A post belongs to one `category` (`POST_CATEGORIES`, eight values in board order) and carries
  `tags: { en, my }[]`. `groupPostsByCategory` drives the board; do not go back to one flat list.
- The product select only offers products of the chosen category, and `chooseCategory` clears a linked
  product from another category. Creating from a group header preselects that category's first product so
  the attribute specs match the Price Table.
- Tags: `POST_TAG_LIMIT` 8, `POST_TAG_MAX_LENGTH` 24, English required, Burmese falls back to English.
  `postTagsText` feeds search, so both languages are searchable — keep it in the filter.
- `normalizeTshirtPostOptions` backfills `category: "T-Shirt"` and cleans tags; older stored posts must keep
  loading. Any new seed post needs a category, tags and options that exist in the chain
  (`TSHIRT_POST_ATTRIBUTES` + `CATEGORY_POST_ATTRIBUTES`).
- `tests/editor-attributes.test.cjs` checks seed attributes against both vocabularies; a category-specific
  seed post (cupType, kidsSizeBand, capStyle, …) needs that union, not just the T-shirt list.
- The headless container has no Myanmar font: Burmese text renders as boxes in screenshots. Verify Burmese
  by reading DOM text, not pixels.

## Security headers and the proxy file (`apps/web/src/proxy.ts`)
- Next 16 deprecated `middleware.ts`: the build warns and the convention file is `proxy.ts` exporting `proxy`.
  Do not rename it back; the deprecation warning returns and the file may stop loading.
- The CSP is written around what the app loads: `img-src data: blob:` (every design preview and uploaded
  photo is a data URL), `style-src 'unsafe-inline'` (canvas geometry), `connect-src https: wss:` (Supabase
  and the API routes). Tightening any of these breaks the editor — verify by loading `/create`, adding a text
  layer and a photo, and looking for `Refused to` in the console.
- `tests/security-headers.test.cjs` asserts the six headers on `/`, `/create`, `/admin/posts`, `/products`,
  `/checkout`, and reads the source to catch a header being dropped from `proxy.ts`.
- Verify in Chromium with `Log.enable` + `Log.entryAdded`; CSP refusals arrive there, not as exceptions.

## The admin API guard (`apps/web/src/lib/admin-api-guard.ts`)
- `/api/admin/*` routes call `authorizeAdmin` before reading any data. Two proofs: a bearer token equal to
  `ADMIN_API_TOKEN`, or a Supabase user whose `app_metadata.role` is `admin` (only the service role can write
  that field). Anonymous callers get 401 with one shape for every reason, so the route cannot be probed.
- The token path is server-only and never appears in a bundle: it is read as `env?.ADMIN_API_TOKEN` in a
  `use server`-free module used only by route handlers, and it is not `NEXT_PUBLIC_`.
- P0-2 (real Supabase staff sessions) replaces the token path; keep both accepted until then.

## One pack: GLB + print-area SVG + design (`lib/asset-pack.ts`, `lib/pack-health.ts`)
- **One resolver decides every product's files**: `resolveAssetPack` walks the R2 pack (exact variant → its
  parents → the folder name → the product's own pack) → the shipped `public/glb` shelf → the SVG-extruded
  surface. The 2D card, the 3D card and the product page all read its answer; do not add a second lookup.
  The variant is the header's MH Cuttings in the editor and the phone's **Brand/Model** on the product page.
- Bucket folders are the owner's own, with case and spaces (`GLB/Phones/iphones/iphone17promax/`,
  `mockups/Phones/iphones/iphone6/`, `designs/Phones/iphone-6 Design 1.svg`); only the URL is encoded.
  `lib/r2-pack-listing.ts` (`packsFromListing`) turns the `mhfashionwk` listing into packs and marks a
  borrowed print area **provisional**; the listing Worker answers `500 no_bucket` until its R2 binding is set,
  so the built-in `R2_ASSET_PACKS` is the runtime source today.
- **A print-surface model names its face**: a `Print_*` mesh (`Print_Back`, `Print_Front`, `Print_Wrap`).
  `printMeshFor`/`printMeshOrientation` turn the model so that face looks at the viewer (front) or away
  (back); no `Print_*` mesh keeps the neckline heuristic, which is why the shipped T-shirt is unchanged.
  A phone case opens on its printed face (`EditorMockupPreview` adds 180° for a `back-body` print-area mockup).
- `lib/pack-health.ts` measures the SVG print area, the GLB print plane (aspect **and** real size) and the
  design `viewBox`; **2 %** aspect tolerance. Outside it the pack is flagged, naming both numbers and the
  file. A pack without a print area guide is only a note when the model has no print surface (the panel
  mapping measures it), and an issue when it has one.
- Checks: `npm run pack:check` (offline fixtures + the shipped shelf) and Admin → Designs → **Pack check**
  (`/admin/pack-check` → public `/api/pack-check`). `tests/asset-packs.test.cjs` pins the resolver, the
  variant chain, the health rules and the placement numbers; `tests/pack-browser-check.cjs` is the browser
  probe (T-shirt red, phone light with a dark print, the check lists both packs).
- **`models/t-shirt.glb` is a 404 in the bucket** (2026-12-20): the T-shirt pack names the shipped
  `/glb/mh-fashion/t-shirt/crew-neck/model.glb` instead. Point it back at the bucket once that file exists.

## Configuration drift (`apps/web/.env.example`)
- `tests/env-example.test.cjs` fails when the example and the code disagree in either direction. It finds a
  name three ways: `process.env.NAME`, a payment provider's `requires: [...]`, and `env.NAME` inside
  `lib/payment-webhook.ts` / `lib/admin-api-guard.ts`. Add the new name to the example in the same commit, or
  the suite goes red.
- Bindings (`RATE_LIMIT_KV`, `MH_FASHION_ASSETS`, `MH_FASHION_PRIVATE`, `ASSETS`) are not env vars; they are
  documented as comments in the example and set in `wrangler.jsonc`.

## CI pipeline (`.github/workflows/deploy-cloudflare.yml`)
- Order: secrets check → `npm ci` → `npm audit --omit=dev` → **lint** → `next build` → **full suite against a
  local production server** → `tsc` → `cf:build` → `wrangler deploy --dry-run` → deploy → **smoke**.
- The smoke hits `/`, `/nyein`, `/products`, `/create`, `/admin/login` on the Worker and fails naming the URL
  and the `wrangler rollback` command. It checks status codes only, so a 200 error page still passes.
- The smoke base URL is hard-coded (`https://mhfashion.mhfashionmm.workers.dev`); change it in the workflow if
  the Worker's route changes.
- The suite step needs `MH_TEST_ORIGIN` and `GUIDE_TEST_ORIGIN`; both are set to `http://127.0.0.1:3000`.
