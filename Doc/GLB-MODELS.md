# GLB model shelf

One folder per product, so adding a Phone cover or Bag model is a folder and a manifest row — no code change.

```
apps/web/public/glb/
  manifest.json          the shop's list of models
  t-shirt/
    model.glb            the authored four-panel T-shirt (3.12 MB)
```

## Rules

- **Folder name = product slug**, lowercase and dashed (`phone-cover`, `kids-t-shirt`, `bag`). The file is
  always `model.glb`, so a URL is `/glb/<slug>/model.glb` and nothing has to guess an extension.
- **`manifest.json` is the list.** A row is `{ slug, product, name, url, fallback?, note? }`. The editor reads
  the shelf through `glbModelFor(product)` in `apps/web/src/lib/glb-models.ts`; a product with no row keeps the
  3D surface built by extruding its own SVG mockup panels, so a missing model is never an empty card.
- **A model dresses its product automatically.** `withGlbModel()` in `EditorMockupPreview.tsx` fills
  `modelUrl` / `modelFallback` from the shelf when the product definition does not name one. The T-shirt keeps
  the R2 copy first (`models/t-shirt.glb`) and this shelf as its fallback; every other product has no model yet.
- **≤ 5 MB, Y-up, metres**, origin at the centre of the chest print area, four panels named by position
  (torso front/back, left/right sleeve) so the existing panel mapping can measure them.
- **The 2D mockup stays the SVG.** The shelf only replaces the 3D surface; `editor-mockups.ts` still owns the
  SVG source, the print areas and the artwork transforms.

## Adding a model

1. Put the file at `apps/web/public/glb/<slug>/model.glb`.
2. Add a row to `public/glb/manifest.json` and to `GLB_MODELS` in `src/lib/glb-models.ts`.
3. Run `npm run glb:check` — it fails on a missing file, a file that is not a real GLB (`glTF` header), a
   duplicate slug, an unsafe slug, or a product the editor knows that the manifest does not list.
4. Open `/create`, add the 3D mockup for that product, and confirm the card reads "3D Mockup · GLB garment"
   and shows the print in the right place.

## Production

The editor tries the R2 object first where one exists (`models/<product-slug>.glb` in `mh-fashion-assets`,
see `Doc/R2-STORAGE.md`). The `public/glb/` shelf ships with the site, so the 3D card works before a bucket
object is uploaded and survives a bucket outage. `npm run glb:check` checks the shipped files only; a remote
row is printed without being fetched.

## Tests

`tests/glb-models.test.cjs` pins the slug rules, the manifest parser (a bad row is reported, not fatal), the
"no model → SVG surface" fallback, that every shipped row names a real GLB, and that the editor reads the
shelf instead of hard-coding a path. `tests/glb-mockup.test.cjs` and `tests/glb-panel-mapping.test.cjs` read
the same file for the model-geometry checks.
