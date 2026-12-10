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
- **A design names its model.** Posting a design in Admin → Designs requires the Cutting GLB beside the
  product types (`designDraftIssues` refuses an empty or off-shelf key), so no design reaches the press
  without the model it is photographed on. The drawer lists the shelf and names the cuttings that still have
  no folder.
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
