# GLB model shelf

Brand → product → variant, so a new cutting, a new phone brand or a whole new line is a folder and a
manifest row — no code change.

```
apps/web/public/glb/
  manifest.json
  mh-fashion/
    t-shirt/
      crew-neck/
        model.glb            the authored four-panel T-shirt (3.12 MB)
    phone-cover/
      samsung/
        galaxy-s24/
          model.glb
  nyein/
    t-shirt/
      polo-neck/
        model.glb
```

## Why the third level

A T-shirt is not one garment: Crew Neck, V-Neck, Polo Neck and Round Neck are different cuttings, and each
will get its own model. A phone cover differs by the phone it fits, so its variant folder is the phone's own
brand and model (`samsung/galaxy-s24`). A variant may be one or several slash-separated segments; the resolver
walks them from the deepest to the shallowest.

## Rules

- **Folders are lowercase-dashed** (`mh-fashion`, `t-shirt`, `crew-neck`, `galaxy-s24`). A segment is refused
  when it is empty, upper case, or contains `..`, a leading `/` or `//`.
- **The file is always `model.glb`**, so a URL is `/glb/<brand>/<product>/<variant>/model.glb`.
- **`manifest.json` is the shop's list.** A row is `{ brand, product, variant, name, url, fallback?, note? }`;
  `brand` is `MH Fashion` or `Nyein`, `product` is the editor product (`T-Shirt`, `Phone`, `Bag`, …).
- **The fallback chain** (`glbModelCandidates`): the exact variant → its parents (`samsung/galaxy-s24` →
  `samsung`) → `<product>/default` → the product folder itself → the product's own `modelUrl` → the 3D surface
  extruded from the SVG panels. A missing model is never an empty card.
- **A design names its model, in three steps.** Posting a design in Admin → Designs requires the product and
  then that product's own variant: a **Cutting** for a T-shirt, a **Phone model** for a phone cover
  (`glbVariantLabel` names the third select, `glbVariantDisplay` prints `samsung/galaxy-s24` as
  `Samsung · Galaxy S24`). `designDraftIssues` refuses a missing product, a missing variant and a key that is
  not on the shelf, so the Save button and the store share one rule.
- **The cutting drives the model.** `EditorHeaderBar2` reports MH Cuttings up to `/create`, which passes it to
  `EditorCanvas` → `EditorMockupPreview variant`; `glbModelFor({ product, variant })` then picks the folder.
  Dropping `mh-fashion/t-shirt/v-neck/model.glb` is all a V-neck needs.
- **≤ 5 MB, Y-up, metres**, origin at the centre of the chest print area, four panels named by position
  (torso front/back, left/right sleeve) so the existing panel mapping can measure them.
- **The 2D mockup stays the SVG.** The shelf only replaces the 3D surface; `editor-mockups.ts` still owns the
  SVG source, the print areas and the artwork transforms.

## Adding a model

1. Put the file at `apps/web/public/glb/<brand>/<product>/<variant>/model.glb`.
2. Add a row to `public/glb/manifest.json` and to `GLB_MODELS` in `src/lib/glb-models.ts` (key
   `<brand>/<product>/<variant>`, e.g. `mh-fashion/t-shirt/crew-neck`).
3. Run `npm run glb:check` — it fails on a missing file, a file that is not a real GLB (`glTF` header), a bad
   folder segment, a duplicate key, or a key the editor knows that the manifest does not list.
4. Open `/create`, pick that product and cutting, add the 3D mockup, and confirm the card reads
   "3D Mockup · GLB garment" with the print in the right place.

## R2

The owner's plan is to keep the GLB files in **R2**, not in GitHub. Nothing in the picker is hard-coded to a
folder: `glbManifestUrl()` reads `<NEXT_PUBLIC_R2_PUBLIC_URL>/glb/manifest.json` when the bucket is configured
and the shipped `/glb/manifest.json` otherwise, and the design drawer merges the manifest rows over the
shipped ones (`glbShelf(models)`). So a model uploaded to R2 with a manifest row appears in the admin with no
code change, and `designDraftIssues(draft, models)` accepts it.

Still shipped-side: the editor's 3D card resolves `glbModelFor()` from `GLB_MODELS`. Pointing it at the R2
manifest too is the follow-up when the bucket is live — the same `glbManifestUrl()` fetch, and the shipped
shelf stays the fallback.

## Production

The editor tries the R2 object first where one exists (`models/<product-slug>.glb` in `mh-fashion-assets`, see
`Doc/R2-STORAGE.md`). The `public/glb/` shelf ships with the site, so the 3D card works before a bucket object
is uploaded and survives a bucket outage. `npm run glb:check` checks the shipped files only; a remote row is
printed without being fetched.

## Tests

`tests/glb-models.test.cjs` pins the folder rules, the candidate chain, the manifest parser (a bad row is
reported, not fatal), the "no model → SVG surface" fallback, that every shipped row names a real GLB, and that
the editor reads the shelf instead of hard-coding a path. `tests/glb-mockup.test.cjs` and
`tests/glb-panel-mapping.test.cjs` read the same file for the model-geometry checks.

## The pack contract (owner, 2026-12-20)

**One pack is three files that must agree.** The GLB (the model), the print-area SVG (the drawing that says
where artwork may go) and the design SVG (the sample artwork) describe the same rectangle; if they disagree,
the artwork is stretched onto the product and nothing else can fix it.

```
GLB/<Family>/<series>/<model>/<file>.glb        the authored model
mockups/<Family>/<series>/<model>/<file>.svg    its print-area drawing
designs/<Family>/<design name>.svg              a sample design
```

The folder names are the owner's own (`Phones`, `iphones`, `iphone17promax`, `iphone-6 Design 1`), including
their case and spaces; only the URL is percent-encoded. The T-shirt keeps its two flat bucket files and the
copy the site ships, because `models/t-shirt.glb` answers **404** in the bucket (checked 2026-12-20) — the
pack names `/glb/mh-fashion/t-shirt/crew-neck/model.glb` instead.

### One resolver

`lib/asset-pack.ts` (`resolveAssetPack`) is the only place the order is decided:

1. the **R2 pack** for the product (the exact variant, then its parents, then the folder name, then the
   product's own pack) — `lib/r2-assets.ts`;
2. the **shipped shelf** (`glbModelFor` over `GLB_MODELS`) — `lib/glb-models.ts`;
3. the **SVG-extruded surface** (no authored model at all).

The 2D card, the 3D card and the product page all read this answer, so they cannot disagree about which GLB
or drawing a product wears. The editor passes the header's **MH Cuttings** and the product page passes the
phone's **Brand/Model** as the variant.

### The model names its print surface

A print-surface model names the printed face: a mesh whose name starts with `Print_` (`Print_Back`,
`Print_Front`, `Print_Wrap`). `printMeshFor` / `printMeshOrientation` in `lib/glb-panel-mapping.ts` turn the
model so that face looks at the viewer (a front print) or away (a back print), and the panel's own normal
decides width/height. A model with **no** `Print_*` mesh keeps the older neckline heuristic — the shipped
T-shirt is measured that way, so it is unchanged.

A back-printing product (a phone case) therefore opens showing its printed face: `EditorMockupPreview` adds
180° when the live panel is `back-body` and the mockup is a print-area drawing.

### The numbers

`lib/pack-health.ts` measures the files themselves (no network, no three.js):

- the print area's aspect (width ÷ height) from the SVG's `print-area*` group, or — for a panel drawing like
  the T-shirt's — the note that the panel's artwork transform is the area;
- the print plane's aspect and **real size** from the GLB's `Print_*` mesh (metres);
- the design's `viewBox` aspect.

**Tolerance 2 %** of aspect ratio. Outside it the pack is flagged, names both numbers and the file, and the
cards take the next fallback. A pack that works but is not final (the iPhone 17 Pro Max wearing the iPhone 6
drawing and design) is **provisional**: it renders, and every surface says so.

### Where it is checked

- `npm run pack:check` (`scripts/check-asset-packs.cjs`) runs the measurement offline on fixtures it builds
  itself — a matching pack, a wrong aspect, a GLB with no print plane, four random bytes — plus the shipped
  shelf's header and size. Exit 1 means the checker disagrees with its own fixtures.
- Admin → Designs → **Pack check** (`/admin/pack-check`) reads the real bucket through `/api/pack-check`
  (public: every file it reads is public; rate-limited, `no-store`) and lists each pack with its numbers.
  It asks the `mhfashionwk` listing Worker for the folder list and falls back to the built-in packs when the
  Worker is down — it answers `500 no_bucket` today because its R2 binding is not set (see
  `Doc/R2-LIST-WORKER.md`).
- Verified 2026-12-20 against the live bucket: the iPhone pack's print plane is 78.0 × 163.4 mm against a
  0.4852 drawing (1.6 % — inside tolerance), its design viewBox 0.4851 (0.02 %), and the T-shirt's shipped
  3.13 MB model reads with the panel-mapping note.

## The design SVG is cleaned before it is served

A design export from Illustrator is not a file an `<image>` can load: it declares a DTD with `ns_ai`/`ns_graphs`
entities, carries a C2PA `<metadata>` block, and its `Layer_1` is the print area with red and blue guides.
`lib/design-svg.ts` now runs in this order in `/api/design-svg`:

1. `sanitizeDesignSvg` — removes scripts, `on*` handlers, `foreignObject`, external `href`/`xlink:href` (a
   `#id` or a `data:` image is kept), `@import` and `url(http…)`; a file that still contains `javascript:` or
   a `<script` afterwards is **refused with 422** rather than served.
2. `stripDesignGuides` — removes the DTD, the XML declaration, `<metadata>`, the entity-declaring namespace
   attributes, and every guide group: `guides`, `guide`, `print-area`, `guide-*`, `print-area-*`,
   `data-guide="true"`, and `Layer_1` **only when it holds a print area or a guide** (an export whose first
   layer is the artwork is left alone).
3. `withIntrinsicSize` — writes the file's own pixel size, so an image decodes it sharply.

The route answers with `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` and
`X-Content-Type-Options: nosniff`, so even the artwork cannot reach the network from the browser.
