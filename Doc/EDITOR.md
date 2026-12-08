# MH Fashion Editor — how it works

This document describes the editor at `/create` exactly as the code behaves today. It is written from
the source, not from earlier plans: every section names the file that implements it. What the editor
does not do is listed in Part II of `Plan/PLAN.md` (II.4), not here.

## 1. Layout

`app/create/page.tsx` renders three stacked parts inside one screen-height column:

1. the site `Header`,
2. `EditorHeaderBar2` — product, print method, fabric, knit, MH cuttings, GSM, colour, size, save, buy and
   the live price. Every list it offers comes from `lib/editor-attributes.ts`, the same lists the admin price
   book is built from,
3. `EditorCanvas` (the file name in the code) — everything else: the canvas, the mockups, the tool bar,
   the Edit sidebar, the Layers box and the Adjustment box.

The canvas area does not scroll; panels open over it. On a phone the bottom navigation keeps its real
height, so the editor never sits under it.

## 2. Canvas and workspace

- The print canvas is 4500 × 5400 px at 300 dpi, transparent, and starts blank (`lib/editor-canvas-spec.ts`).
  It never holds placeholder artwork.
- Around it is a pasteboard (`aria-label="Artwork pasteboard"`) where a layer can be parked outside the
  print area. A layer can travel up to 2400 units from the canvas (`CANVAS_LAYER_TRAVEL_LIMIT`).
- Drawing tools stay on the canvas; moving, resizing and rotating a layer do not, so a layer can be
  dragged partly or fully outside and still be grabbed.
- `Ctrl`/`Cmd` + wheel zooms between 0.25× and 3×; a plain wheel pans. `+`, `−` and `Reset view` do the
  same from the buttons in the workspace corner.
- Holding Space and dragging pans, whichever tool is active.
- A grid can be shown over the canvas from the canvas options menu (the small circle on the canvas edge).

## 3. Tools

`components/EditorToolsBar.tsx` shows nine tools, in this order:

| Tool | What it does |
|---|---|
| Move | selects a layer or group and drags it; drag on empty canvas to box-select several layers (Shift/Ctrl/Cmd adds, Ctrl/Cmd+A selects all); arrow keys nudge the selection |
| Hand | drags the view |
| Pencil | freehand line drawing at the pen width |
| Pen | click to place anchors, drag to pull a Bézier handle, Enter finishes, Escape discards |
| Text | click to place a text box and type in it; new layers take the Text tool defaults |
| Brush | freehand painting with the brush settings |
| Eraser | erases with the brush nib, or deletes a whole stroke in stroke mode |
| Shape | drags out a shape from the selected preset |
| Gradient | drags out the gradient axis |

The bar also carries the foreground and background colour swatches with a swap button, the shape
presets, and Undo / Redo. It collapses to a small bar, and on a phone it becomes a compact bar at the
bottom centre with ~44 px targets.

Tool settings are kept in `EditorToolOptions` and normalised on load, so a partial or stale settings
object cannot break a tool. Each tool has its own box at the top of the Adjustments panel
(`Tool Options · <tool>`):

| Tool | Box contents |
|---|---|
| Brush / Pencil | preset chips that paint their own nib, a live stroke preview, nib (tip, size, angle, roundness), paint (opacity, flow, spacing, smoothing), edge (softness, feather), shape dynamics (size/opacity/angle/roundness jitter, jitter floor, scatter, fade-out), dab blend, reset to default |
| Eraser | nib presets (Soft, Hard, Block, Fine) drawn as dabs, mode, nib, size, hardness, opacity, flow, spacing, angle, roundness, clear erasures |
| Pen | path width, width presets (1, 3, 6, 12, 24), cap |
| Text | defaults for a new text layer: size, font, weight, alignment, letter spacing, colour (or follow the toolbar) |
| Shape | the nine shape presets, each drawn with the path builder the canvas uses |
| Move | arrow pad with 1 / 10 / 50 unit steps, plus the layer's current offset |
| Gradient | shape, preset, reverse the ramp |
| Hand, Remove BG | a short hint only |

Boxes write one field at a time; `updateToolOptions` merges each tool group into the stored settings
instead of replacing it, so changing the font weight cannot reset the size that was just picked.

## 4. Layers

A layer (`EditorArtworkLayer`, `lib/editor-layers.ts`) has an id, a name, a kind, visibility, lock,
opacity, fill opacity, blend mode, a group id, a link id, and the content for its kind:

| Kind | Content |
|---|---|
| `artwork` | freehand strokes plus eraser passes |
| `text` | the text content object |
| `shape` | one or more SVG paths with a style |
| `image` | the image source and its adjustment values |
| `gradient` | gradient type, stops and axis |

The Layers box (`components/EditorLayersPanel.tsx`) is the list of layers:

- Rows can be dragged to any position in the stack.
- A group is a folder row with its children underneath; a child can still be selected and edited on its
  own, and moving the folder moves the group.
- Each row has visibility, lock, mask, name (renamed in place) and an options menu.
- The header has Opacity and Fill number inputs, a blend mode control (normal, multiply, screen,
  overlay), Group / Ungroup, Link / Unlink, and mask add/toggle.
- Selecting a mask thumbnail switches the brush to paint that mask instead of artwork.
- Thumbnails show the layer as painted, including erasures, masks, text effects and gradient fills.

Linked layers move and resize together; links are separate from groups.

Masks are non-destructive: a mask stores its own strokes, black hides and white reveals, and the artwork
underneath is never changed, so a mask can be edited or removed later.

Erasures are a second, subtractive channel on artwork layers; they are painted as a mask in the canvas
and in the thumbnail, and a button clears them.

## 5. Selection and transform

- Placement is done on the canvas, the way Kittl does it: drag to move, the eight handles to resize, the
  round handle to rotate. The Adjustments panel has no Arrange box yet; the panel that replaces it is
  designed in `public/editor-adjustments-mockup.html` (Plan E22) and is reviewed before it is built.
- Duplicate, flip, rotate and reset live on the canvas toolbar and in the Edit sidebar, so the panel does
  not repeat them.

- The selection box is computed from the content: the union of a group's children, the painted text plus
  its effects and decorations, a shape's paths, or an image's box.
- Eight square handles resize; a round handle below the box rotates. Handle hit areas scale with the box
  (`min(15, max(5, shortestSide * 0.3))` px) and the rotate handle sits far enough below to never overlap
  the bottom-centre handle.
- Pressing a layer selects and drags it. Pressing the selection box drags the current selection, unless
  another layer sits under the pointer, in which case that layer is picked.
- With the Move tool, arrow keys nudge the selection by 1 unit, or 10 with Shift.
- Rotation snaps to 15° while snapping is on.

## 6. Text

Text is added with the Text tool, with `Add Text` in the Edit sidebar, or by adding a text layer from a
design; each one creates a text layer and opens the inline editor.

- Typing happens in a text box drawn over the canvas, aligned to the drawn baseline. It grows with every
  wrapped line instead of scrolling the caret out of view.
- While typing, the workspace pans so the caret line stays visible. The pan follows the **visual**
  viewport, so the part a phone keyboard covers does not count as visible, and it runs again when the
  keyboard opens, the screen rotates or the window resizes — not only when the text changes.
- Enter adds a line, Escape stops editing. Choosing another tool also ends editing, and re-entering a
  text layer puts the caret at the end of the text.
- Text wraps to the layer's `wrapWidth` (880 units for new text). Text saved before wrapping existed has
  no width and stays unwrapped.
- **Text styles** apply a look in one click, on three shelves:
  - *Classic*: Neon, Aurora, Sunset, Halo, Sticker, Retro, Chrome, Outline, Shadow, Echo, Striped,
    Long shadow, Comic, Isometric, Varsity, Poster.
  - *Fill*: Hollow, Dots, Checker, Grid.
  - *3D materials*: Chrome 3D, Gold, Ice, Lava, Balloon, Jelly, Wood, Marble, LED, Comic 3D, Isometric. Every tile paints the preset's
  real effect stack on a sample "Aa", through the same renderer the canvas uses, so the tile is the result.
  A preset only writes an effect stack, so every part of it can still be tuned, reordered or removed; the
  tile stays highlighted only while the stack still matches it.
- Colour fields for text, shape fill, shape stroke, decoration and the photo border carry a row of brand
  swatches beside the colour wheel.
- The Adjustment box styles the whole layer: font family (with search and recent fonts), size, colour,
  weight, italic, underline, alignment, letter-spacing and line height.
- **Fonts come from the shop's R2 bucket** (`fonts/manifest.json`, `lib/editor-fonts.ts`,
  `lib/editor-font-library.ts`). The picker lists the manifest's fonts shelf by shelf (Sans, Serif,
  Display, Script, Burmese) and only the fonts a text layer actually uses are fetched, as `@font-face`
  rules with a Latin and a Myanmar `unicode-range`. Without a manifest — or with one the bucket cannot
  serve — the picker falls back to the eight system fonts (Inter, Arial, Georgia, Impact, Courier New,
  Trebuchet MS, Verdana, Times New Roman), so nothing on screen changes until fonts are uploaded. A layer
  stores the family name, so a design made with a font that is later switched off still paints in the
  fallback stack. A manifest entry without a licence, with a file outside the bucket, or with a shelf the
  editor does not show is skipped and named, never fatal. See `Doc/R2-STORAGE.md` §3.2b for the file
  layout and the manifest shape.
- **The list shows the font.** Each name in the picker is painted in its own face, so opening the Font section
  loads one file per font (the regular, else whatever the font ships) — not the whole family.
- **The download carries the font.** "Download my design" inlines the `@font-face` rules of the fonts the
  artwork uses as base64 into a `<defs><style>` block, because the PNG is rasterised through an `<img>`,
  which fetches nothing. A font file that cannot be downloaded is left out and the file falls back, so a
  broken bucket never blocks the export.
- Effects are a stack, and the box lists them as pictures: each tile paints a sample "Aa" with that one
  effect, and each row of the stack shows its own thumbnail. The kinds are shadow, outline, glow, offset,
  echo, extrude, stripe, blur, gradient, pattern, hollow, bevel and gloss. Each can be added, enabled or
  disabled, moved up or down, removed, and given its own colour, offset, blur or width.
  A gradient fill takes two colours and paints over the glyphs; a pattern fills them with dots, a grid or a
  checker; a blur paints a soft copy behind them; a hollow turns the glyphs into an outline; a bevel lights
  one edge and shades the other, which is what raises a face off its side; a gloss clips a light ramp to the
  upper half of the glyphs, the way a foil balloon catches light.
- An extrusion takes a **far colour** as well as its near one, so the side runs dark to light and reads as
  depth instead of a flat slab.
- **Transform** (warp) tiles paint Plain, Arch and Wave through the same renderer, so the bend on the tile is
  the bend on the canvas.
- Decorations: a horizontal line, a colour cut or an oblique cut, each with its own colour and width.
- Transform presets: plain, arch and wave are painted; circle is offered but paints nothing (see
  Part II of `Plan/PLAN.md` (II.4)).
- The transform box follows the painted glyphs plus effects and decorations, so it never cuts through the
  artwork.

## 7. Shapes

Nine presets: rectangle, rounded rectangle, ellipse, triangle, diamond, line, arrow, star, hexagon.

- Style: stroke colour and width, fill on/off and colour, line style (solid, dash, dot), corner rounding,
  drop shadow and glow.
- Shape Builder: merge, subtract, intersect and exclude. It works on any closed path on the layer —
  presets, rotated shapes and pen paths — because the geometry (`lib/editor-path-boolean.ts`) flattens
  every path into rings, splits it where the sides cross, keeps the pieces each operation wants and chains
  them back into rings. The first path is the base, so subtract cuts the rest out of it; the result is one
  path, and the transform box follows it. Curves are sampled at 0.25 artwork units (about one print
  pixel), and a result that would be empty leaves the artwork untouched.
- New shapes are added as paths on one shape layer rather than a new layer per shape.

## 8. Pen

- Click places a corner anchor, click-drag pulls a Bézier handle, and clicking near the first anchor
  closes the path.
- Enter finishes an open path; Escape discards the path being drawn.
- Once the path exists, anchors and handles can be dragged (Alt breaks handle symmetry), a node can be
  inserted on the path, and a node can be removed.
- Pen width and cap (round, butt, square) come from the tool options.

## 9. Brush and eraser

- Brush: size, hardness, flow, spacing, shape (round, square) and blend (normal, multiply, screen), with
  presets in the tool options, and a reset that restores the tool defaults. Each preset chip paints a row of
  nib dabs at its own size, tip, roundness, softness, scatter and opacity, and a live strip under the presets
  shows the current settings.
- Eraser: brush mode erases with the nib, stroke mode removes a whole stroke; both are stored as erasure
  passes on the layer, so they can be cleared. Nib presets (Soft, Hard, Block, Fine) set size, hardness,
  opacity, flow and spacing in one press, and each chip shows its nib as a row of dabs.
- Strokes are smoothed as they are drawn and stored as points on the layer.

## 10. Gradients

- Types: linear, radial, angle, reflected, diamond.
- Up to 8 stops, each with colour and opacity, plus presets.
- The gradient axis is drawn on the canvas and can be re-dragged; the Adjustment box also exposes the
  start and end coordinates.
- The gradient is stored on a gradient layer and previewed in its Layers thumbnail.
- "Reverse the ramp" in the tool options flips the preset before it is laid down, so the last colour
  starts the axis.

## 11. Images

- Upload from the Edit sidebar or with the upload control. An upload is compressed in the browser to at
  most 2 MB and 2000 px on its long edge before it becomes a layer.
- The Adjustment box offers photo adjustments in nine groups: basic tone, curves, colour mixer, colour
  grading, levels, selective colour, channel mixers, detail and effects. Auto and reset buttons are
  provided per group.
- Values are stored on the layer as instructions, so the photo itself is never overwritten.
- An image layer can carry a mask like any other layer.
- **Frame** rounds the corners and draws a border. Both are painted inside the image box (the border is
  inset by half its own width), so the transform outline still hugs the photo.
- **Print quality** is the effective ppi of the photo on the print canvas: 300 dpi × the photo's own
  pixels ÷ the print pixels its box covers (one artwork unit is 4.5 print px), taking the lower axis, so a
  photo stretched on one side only is limited by that side. Rotation and masks do not change it.
- The number shows as a badge on the image row in the Layers box (tap it on a phone to open the Adjustment
  box) and as a line at the top of the Adjustment box. The steps are good at 150 ppi and above, low from
  100 to 149, and very low below 100; those thresholds are placeholders from the print desk.
- Shrinking a photo past a step makes the tool bar say it once ("print quality dropped to N ppi"). It
  never blocks Save or Buy, and a layer stored without its pixel size shows no number at all.

## 12. Mockups

- The print canvas remains the default view. `Add Mockup` opens the SVG preview; the adjacent green-dot
  options menu offers `Add Mockup` for the 3D preview. The current garment SVG defines `front-body`,
  `back-body`, `left-sleeve` and `right-sleeve` print paths.
- Dragging one or more Canvas layers onto a named SVG path creates a separate artwork snapshot and
  placement for each accepted layer. The source Canvas layer returns to the exact offset where its drag
  began; its content, visibility, scale and rotation are not changed by creating the mockup instance.
  A later Canvas edit does not replace the placed snapshot.
- A drop is accepted only when its pointer is inside the actual source SVG path geometry, not merely inside
  a rectangular approximation. The four `PANEL_PATHS` used for hit-testing match the `d`
  values of `front-body`, `back-body`, `left-sleeve` and `right-sleeve` in
  `public/editor/mockups/2d/tshirtpatten.svg`.
- Each placed layer has its own move target, eight resize handles and rotate control. Selecting a placement
  and using **Mockup options → Delete placement** removes only that SVG instance; the Canvas source and
  neighboring placements remain. Placement changes participate in Undo/Redo and the working design
  draft. The 3D preview consumes the same placement list and scale/offset values for its artwork overlay.
- The 3D card maps each placement onto the GLB garment, not onto a fixed rectangle. On load it reads the
  mesh, turns the model so the arms run along X and the front faces +Z, classifies the triangles into the
  four panels (`front-body`, `back-body`, `left-sleeve`, `right-sleeve`) and measures each panel's surface
  bounds. The placement's box is projected into that panel, and its artwork texture is cropped to the same
  box, so a layer sits at the same relative position on the 3D shirt as it does on the SVG path. Moving,
  scaling or rotating a placement moves, scales or rotates the decal; the back panel is mirrored for the
  viewer behind the shirt. The card opens at 0° (front). There is no bottom slider: a small in-card
  rotate icon drags the garment left/right (yaw), and a visually hidden rotation range keeps keyboard
  control. There is no up/down tilt. The front/back placements follow the turn. The card fits the
  garment with `EDITOR_FIT_MARGIN` 0.80 — 20% closer than the exact bounding-sphere fit — so it fills
  more of the frame while the shirt's silhouette stays inside at every yaw.
- The mockup follows the Product box. `lib/editor-mockups.ts` maps each `EditorProduct` to an
  `EditorMockupDefinition`: the SVG file, the panel paths, the artwork transforms and the panel
  bounds. T-Shirt keeps `tshirtpatten.svg` and its authored GLB. Phone switches both cards to
  `public/editor/mockups/2d/phone-cover.svg` — the screen view and the printable case back — and the
  3D card builds its model by extruding the phone's own `back-body` path, because there is no phone
  GLB. The camera module is modelled as a rounded bump with three lenses and a flash. Switching
  product drops placements on panels the new product does not have (the T-shirt sleeves).
- The 3D model is the SVG mockup's paths in three dimensions: for a product with an authored GLB the
  model already assembles the panels; for a product without one, `SvgPathGarmentSurface` extrudes the
  panel outline with `SVGLoader` + `ExtrudeGeometry` and paints each placement as a textured plane on
  its panel's face.
- The 3D artwork matches the SVG placement in colour, sharpness and position. The texture is
  rasterised at 3 px per artwork unit (2048 px cap), tagged sRGB and drawn with an unlit material,
  so the colour is the same as the SVG and is not shaded. The flat phone face turns mipmaps off so
  text stays crisp. Each panel is measured from its own centre: a front placement sits at -Z and is
  mirrored in X (a viewer at -Z sees model -X on their right), a back placement sits at +Z; the
  plane depth uses the measured geometry half-depth, not the extrusion depth. SVG's downward Y is
  flipped with a 180 degree rotation about X, not a negative scale, so the body's caps stay
  correctly wound and the far side cannot show through. The product's `caseGradient` is baked
  into vertex colours, and the camera bump and lenses stay lit.
- The GLB's base-colour map is a mid-grey fabric scan; it is dropped so the shirt keeps the flat
  `SVG_MOCKUP_COLOR` of the 2D mockup (the normal and roughness maps keep the folds). A photo layer's
  tone/colour filter is an SVG `filter` attribute on a wrapper `<g>` around the `<image>`, because an
  SVG loaded as an image (the decal texture) ignores the CSS `filter` property but applies the
  attribute.
- The SVG mockup can declare print areas: `print-area-front` / `print-area-back` for a T-shirt, or
  `print-area` for a jersey. `lib/svg-mockup.ts` reads the named layer paths and their transforms. A
  T-shirt's two areas map to their own torso sub-region; a jersey's single area is a wrap print, and
  the 3D decal spans the garment so the artwork continues onto the sleeves. The 2D surface draws an
  amber dashed print-area outline and does not clip the artwork to it. The SVG text is fetched through
  the image proxy, because a public R2 object is readable as an image but not CORS-readable as text.
- The GLB's embedded textures are decoded from same-origin blob URLs, so the content policy's
  `connect-src` includes `blob:`. Without it the garment renders untextured and the console reports
  `THREE.GLTFLoader: Couldn't load texture`.
- A texture is an SVG loaded as an image, and the browser refuses external resources inside one. A photo
  referenced by URL (the Photos library's Lorem Picsum placeholders, or a licensed R2 photo) therefore
  painted as the browser's broken-image glyph on the decal while the 2D mockup showed the photo. Before the
  texture is cropped, `inlineArtworkImages` fetches each external `<image href>` through
  `/api/image-proxy` and embeds its bytes as a data URL. The proxy accepts only the placeholder photo host,
  public R2 (`*.r2.dev`) and the `NEXT_PUBLIC_R2_PUBLIC_URL` host, caps a response at 8 MB, times out at 10 s and is
  rate limited;
  a photo it cannot fetch keeps its URL.
- In the 2D SVG Mockup, artwork is rendered above the garment SVG and stays visible when it extends beyond
  the Print Area; the actual path decides where a Canvas drop is accepted but does not clip placed pixels.
  Click or drag the visible off-path artwork to select it and move it back. No separate **Placed artwork**
  picker is shown. The Canvas source remains unchanged.
- Each SVG and 3D Mockup card has a small, accessible **×** close button. Closing one hides only that card;
  the other card can remain open, and all artwork placements and Canvas layers are preserved. Reopen the SVG
  from the workspace's `Add Mockup` control and reopen the 3D card from the SVG Mockup options menu.

- The SVG card renders the garment with a realistic fabric pass. `components/GarmentRealisticLayer.tsx`
  draws the original path data and layers a diagonal key/fill light, side and hem shadows, a chest sheen,
  a knit pattern, `feTurbulence` grain, displaced wrinkle strokes, a collar shadow, an inner edge shadow
  and a rim light on top. `lib/garment-appearance.ts` derives the palette, the fold zones and the fixed
  light direction from each component's own bounds, so no path is redrawn or resized. Shadow strength is
  scaled by the garment's lightness (`palette.shade`), so a white shirt stays white and a black one still
  shows form. A second, weaker pass is clipped to the print area after the artwork, so a placed design
  picks up the same folds instead of reading as a flat sticker. This is appearance only: rotation and true
  depth still belong to the 3D card.

- A second, experimental T-shirt surface is built from the panel paths (`lib/svg-garment.ts`): a lofted
  body, sleeve tubes, a neckline collar, deterministic folds and a procedural fabric normal map. It is
  **off** (`USE_SVG_BUILT_TSHIRT = false`): the authored GLB remains the shipped look because the loft does
  not yet match its set-in sleeves, sloped shoulders and crew neck. Flipping the constant in
  `EditorMockupPreview.tsx` renders it for comparison.

## 13. Header bar

`components/EditorHeaderBar2.tsx` holds the order-facing controls:

- Product: T-Shirt and Phone selectable; Hoodie, Cup, Kids and Bag are shown but disabled.
- GSM: 160, 180, 200 and 240.
- Colour and size: selectable, with the colour swatch shown in the trigger.
- The price updates as soon as an option changes.
- Save and Buy are present but disabled: the editor has no save or order hand-off yet.

## 14. Edit sidebar

`components/EditorEditSidebar.tsx` starts as a narrow icon rail and opens a panel for the selected
section:

| Section | Contents |
|---|---|
| Designs | MH Fashion designs, each added to the canvas as layers |
| Elements | the individual layers of those designs as thumbnail cards, plus a search field |
| Photos | a photo library of thumbnail cards, each added as an image layer fitted to the print area |
| Patterns | nine generated pattern fills, each added as a full-canvas shape layer |
| Text | `Add Text` and the text layers that exist in the designs |
| Uploads | upload an image to the canvas, and the images already uploaded |
| Image Create | a prompt field for generated images |

The rail stays visible while a panel is open, and choosing another rail item swaps the panel content.
Anything added here also appears in the Layers box.

The design library is a local placeholder until the storage endpoint exists
(`DESIGN_LIBRARY_STATUS = "pending-r2-endpoint"` in `lib/editor-design-library.ts`).

**Photos** (`lib/editor-photo-library.ts`) is a nine-entry stock library. Until licensed photographs are
bought, every entry points at Lorem Picsum with a fixed seed and carries `placeholder: true`, and the panel
says so in a footnote. Adding one calls `addCanvasPhoto`, which builds an image layer with the entry's URL
and its own pixel size through `imageLayerBox`, so the photo lands fitted to the print area exactly like an
upload. Replacing the `url` with an R2 object and clearing `placeholder` is the whole migration.

**Patterns** (`lib/editor-pattern-library.ts`) are generated, not stored: dots, micro dots, diagonal
stripes, hairlines, grid, waves, checker, crosses and terrazzo, each a `d` string that already tiles the
1000 x 1200 artwork space. A pattern is a shape layer (`patternToDesignLayer`), so it enters the canvas
through the Elements path and the customer can move, scale and rotate it with the tools they already have.
The tiles are trimmed to the canvas rectangle — an unclipped diagonal stripe doubled the layer's bounds and
hung the transform box a canvas-width off each side. Their thumbnail cards sit on a white tile
(`ArtworkFrame light`): pattern ink is dark, so on the dark card the tiles read as empty squares.

## 15. Undo, state and the draft

- Undo and Redo keep the last 30 layer-array snapshots. Every discrete layer change takes one: add,
  delete, duplicate, rename, reorder, group and ungroup, mask add and remove, visibility and lock, and the
  paint, pen, shape and gradient edits. A move, resize or rotate takes its snapshot when the gesture
  starts, not per pixel.
- The appearance fields take no snapshot of their own: the opacity and fill numbers and the blend-mode
  select (`updateLayer`) change the layer in place, so the next undo jumps back past that edit as well.
- Viewport zoom, pan and mockup positions are not in the history.
- Deleting every layer leaves an empty list. The panel still offers Add layer, and a stroke on the empty
  design says "Add a layer before drawing." instead of returning silently (a locked or missing layer says
  "Select an unlocked layer before drawing.", as the Pen tool already did).
- The layer array and each layer's move/scale/rotate are written to the browser's `localStorage` under
  `mh-fashion-design-draft-v1`, 400 ms after the last change (`lib/design-draft.ts`, called from
  `EditorCanvas`).
- Opening `/create` reads that draft back and restores the artwork where it was left, then says
  "Restored the design from your last visit". The restore runs after mount, so the server-rendered blank
  canvas and the first client render still match.
- The draft is treated as untrusted: `sanitizeDesignDraftLayers` drops a layer with no id or with no
  usable content for its kind, drops a stroke or shape path whose points are not a list of finite
  numbers, clamps the opacity fields and keeps the rest, so a half-written or hand-edited draft opens
  with what still paints instead of blanking the page. A layer that paints nothing is kept: that is the
  editor's own blank layer.
- A draft with no artwork (only blank layers) is ignored, so a fresh visit still starts on one blank
  layer. A browser that refuses storage shows "This browser is not saving your design. Keep this tab open
  until you order." once, instead of failing silently.
- The restore half of the draft is done; Save and Buy still do not write anything outside the browser.
- A product page whose product allows a custom design renders that stored draft as its mockup and offers
  an `Edit Design` link to `/create?product=<slug>`. The editor ignores the `?product=` value and always
  opens on the default product.
- Nothing is stored in the database from this route, `clearDesignDraft` is exported but never called,
  and Save and Buy are disabled.

## 16. Phone

- Touch targets are about 44 px and stay that size at any zoom.
- `Pan view` mode: one finger pans the whole view; `+`, `−` and `Reset view` change the view only.
- With pan off, drawing, dragging nodes, moving mockups, moving the artwork and corner resizing all work.
- A second finger cannot take over a gesture the first finger started.
- The Edit sidebar and the Layers box close before they can overlap at phone width.
- Verified with browser touch emulation at 390×844 and in landscape; not yet checked on a physical phone.

## 17. Keyboard and pointer

| Input | Result |
|---|---|
| Space + drag | pan the view |
| Middle-button drag | pan the view |
| Ctrl/Cmd + wheel | zoom |
| Wheel | pan |
| Arrow keys (Move tool) | nudge the selection 1 unit; 10 with Shift |
| Enter (Pen) | finish the open path |
| Escape (Pen) | discard the path being drawn |
| Enter (text) | new line |
| Escape (text) | stop editing |
| Escape (menus) | close the menu |
| Ctrl+Z / Cmd+Z | undo a layer change |
| Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y | redo a layer change |

- Undo and Redo are the tool-bar actions, with the same 30-snapshot layer history. `Cmd+Y` is left to
  the browser, and Alt combinations are ignored because AltGr types characters.
- A focused text field keeps the browser's own undo: while the caret is in an input, a textarea, a
  select, a contenteditable element or a `role="textbox"` element (the inline text editor, the layer
  rename field, number fields) the shortcut does nothing, so typing is never rolled back by the layer
  history.
- On a keyboard layout that does not produce a Latin letter (a Myanmar layout, for example) the physical
  key is used, so the shortcut still works. On a layout that moves the letters (AZERTY) the letter printed
  on the key wins.
- The shortcut works whether the tool bar is expanded or collapsed and while the Layers or Adjustment box
  is open. A phone has no keyboard, so the buttons stay the way to undo.

## 18. Tests

```
node --test tests/*.test.cjs
npm run start --workspace=apps/web -- --port 3000
EDITOR_TEST_ORIGIN=http://127.0.0.1:3000 node tests/editor-touch.cjs
```

| Suite | Covers |
|---|---|
| `tests/editor-layers.test.cjs` | layer defaults, brush metadata, eraser masks, layer masks, live strokes, properties, duplicate, text/element/upload layers, shape paths and style, rounded corners, pen nodes |
| `tests/canvas-shell.test.cjs` | canvas shell, tool bar, layers dock, header bar |
| `tests/photo-adjustments.test.cjs` | image adjustment values and clamps |
| `tests/editor-attributes.test.cjs` | print method, fabric, knit and cuttings option sets |
| `tests/editor-pen-path.test.cjs` | path data, snapping, anchor insert and remove |
| `tests/editor-price.test.cjs` | product, GSM and size price table |
| `tests/editor-shortcuts.test.cjs` | the undo/redo key matrix, the text-field rule, non-Latin layouts |
| `tests/editor-image-ppi.test.cjs` | the print ppi formula, its levels, and the layers it cannot measure |
| `tests/editor-path-boolean.test.cjs` | the four builder operations on rectangles, curves, rotated shapes and pen paths |
| `tests/canvas-spec.test.cjs` | the frozen canvas spec |
| `tests/editor-touch.cjs` | phone and desktop interaction driven through the browser: tiny artwork, landscape, dark/light, dock arrows, tier resize, drawing |

Known pre-existing failure: the phone **Edit sidebar** section of `tests/editor-touch.cjs` throws on a
`null` `getBoundingClientRect`. It is unrelated to the editor logic, and the assertions before it still
run.
