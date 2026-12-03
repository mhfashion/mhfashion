# MH Fashion Editor Plan

## ရည်ရွယ်ချက်

Editor ကို Main Web App နှင့် folder အဆင့်တွင် သီးခြားထားပြီး တစ်ခုတည်းသော repository အတွင်း standalone module အဖြစ် တည်ဆောက်မည်။ Editor ၏ internal tools, layers, canvas, adjustments, document model, history နှင့် responsive UI ကို `editor/` အောက်တွင်သာ ထားမည်။

## Folder boundary

- `editor/src/components/` — Canvas, Tools, Sidebar, Layers, Adjustments နှင့် Editor UI
- `editor/src/engine/` — Canvas rendering, coordinate conversion, transforms, hit testing
- `editor/src/model/` — Document, layer, group, mask, text, image နှင့် shape types
- `editor/src/state/` — Selection, history, undo/redo, autosave state
- `editor/src/services/` — Upload, asset, export နှင့် Web App integration adapters
- `editor/src/index.ts` — Main Web App အသုံးပြုခွင့်ရှိသည့် public entry point
- `editor/src/contracts.ts` — Web App ↔ Editor connection contract
- `editor/Plan/` — Editor plan
- `editor/Doc/` — Editor work log
- `editor/tests/` — Editor-specific tests

## Integration rule

Main Web App သည် `editor/src/index.ts` နှင့် public contract မှတစ်ဆင့်သာ Editor ကို ချိတ်ဆက်ရမည်။ Editor internal component သို့မဟုတ် internal state ကို `apps/web` မှ တိုက်ရိုက် import မလုပ်ရ။

## Responsive rule

Web/Desktop နှင့် Phone/Mobile သည် တစ်ခုတည်းသော Editor document/selection/history state ကို မျှဝေရမည်။ Desktop တွင် dock/panel layout၊ Phone တွင် sheet/overlay layout သုံးနိုင်သော်လည်း selection, coordinates, transforms နှင့် document data မပြောင်းရ။

## လက်ရှိ migration အဆင့်

1. Editor module folder နှင့် public boundary တည်ဆောက်ပြီးဖြစ်သည်။
2. လက်ရှိရှိနေသော `KittlCanvas.tsx` နှင့် `EditorEditSidebar.tsx` ကို Editor module အောက်သို့ ရွှေ့ပြီးဖြစ်သည်။
3. လက်ရှိ checkout တွင် import လုပ်ထားသော်လည်း မရှိသေးသော Editor dependencies များကြောင့် build integration ကို မပြီးသေးဟု သတ်မှတ်ထားသည်။
4. Dependency source ပြန်ရရှိပြီးမှ Main Web App route adapter နှင့် alias/build configuration ကို ပြင်မည်။

## Photo layer / mask / group behavior contract

### Photo layers

- Photo source pixels must remain unchanged during normal editing.
- `Brush`, `Pencil`, and `Eraser` are permitted on a selected photo, but they are routed to the photo's non-destructive layer mask.
- Selecting one of those tools on a photo automatically creates a mask when one does not exist and selects the mask target.
- On the mask, black (and Eraser) hides photo content; white reveals it. The foreground/background color switch remains the only color control; no extra “Hide/Reveal” UI copy is required.
- `Pen`, `Shape`, and `Gradient` remain unavailable on photo layers because they create vector/content geometry rather than editing raster visibility.
- Photo adjustments remain separate from mask editing. Applying or deleting a mask, disabling it, inverting it, and linking/unlinking it are separate model operations and must be undoable transactions.

### Groups

- A group selection transforms the group as one unit and shows one group-level transform selection.
- Selecting a child inside a group enters child-edit mode: only that child is moved or transformed, while the group remains intact.
- Layer order operations must preserve group membership and z-order. Grouping, ungrouping, child edits, and group transforms must each create one history transaction.
- The current checkout contains group helper references in `KittlCanvas.tsx`, but the authoritative layer model/rendering files are incomplete; group behavior is not considered complete until those dependencies are restored and covered by Editor tests.

### Implementation status

- Photo Brush/Pencil/Eraser routing to a non-destructive mask: started in `editor/src/components/KittlCanvas.tsx`.
- Full raster mask rendering, mask disable/invert/apply/delete, nested groups, and group-aware hit testing: pending restoration of the missing Editor model/engine modules.

### New implementation detail — Pen cutout and Text selection

- A closed `Pen` path on a photo is stored as a filled `maskPaths` entry and rendered inside the SVG luminance mask. The selected closed region is hidden without changing the original image source.
- An open Pen path on a photo is rejected as a cutout because it has no unambiguous filled region; the user must close the path first.
- The Text tool now hit-tests the text layer under the pointer, so clicking a visible text layer edits that layer instead of whichever layer was previously selected.
- Inline text editing now uses the text model's wrapped-line metrics and preserves the caret at the end when reopening an existing layer.
- `maskPaths` is a new model field and must be included in serialization/export and mask undo tests when the missing Editor integration files are connected.

### Refinement and Text property completion

- After a closed Pen cutout, selecting `Brush` or `Pencil` keeps the existing `maskPaths` and records new non-destructive mask strokes on the same photo layer.
- `Eraser` is also non-destructive: it records a hide stroke on the mask using the eraser's size, hardness, opacity, flow, spacing, angle, and nib shape. Switching the foreground colour to white and painting with Brush/Pencil reveals the hidden pixels again.
- Text Adjustments now exposes font family, size, colour, weight, style, alignment, letter spacing, line height, wrap width, text transform, decoration, and effect controls. These updates remain on the selected text layer and do not require retyping its content.

## Mockup architecture roadmap — Canvas / 2D Mockup / 3D Mockup

Editor ၏ presentation flow ကို အောက်ပါအဆင့်သုံးဆင့်အဖြစ် တည်ဆောက်မည်။

1. **Canvas** — လက်ရှိ artwork ပြုလုပ်သည့် main editing canvas ဖြစ်ပြီး layer, text, photo, mask, transform နှင့် design state တို့၏ source of truth အဖြစ် ဆက်လက်ထားမည်။
2. **2D Mockup** — Canvas design ကို သတ်မှတ်ထားသော product/template surface ပေါ်တွင် 2D preview အဖြစ် ကြည့်နိုင်မည့် mockup အဆင့်ဖြစ်သည်။
3. **3D Mockup** — နောက်တစ်ဆင့်တွင် Canvas design ကို 3D product model ပေါ်သို့ map လုပ်ပြီး rotate, zoom, pan နှင့် product view များဖြင့် ကြည့်နိုင်မည့် mockup အဆင့်ဖြစ်သည်။

### 2D Mockup implementation rule

- User ၏ latest instruction အရ လက်ရှိ `Legacy Mockup` implementation ကို Editor UI နှင့် Canvas orchestration မှ ဖယ်ရှားပြီးဖြစ်သည်။ `MockupArtwork.tsx` source ကို migration history/reference အဖြစ်သာ ထားနိုင်သော်လည်း main mockup flow တွင် မသုံးရ။
- အသစ်တည်ဆောက်မည့် 2D Mockup သည် Canvas state မှ design output ကို သီးခြား preview layer အဖြစ် လက်ခံရမည်။ Canvas အတွင်းရှိ editor layer state ကို တိုက်ရိုက်ပြင်ဆင်ခြင်းမပြုရ။
- SVG template metadata သည် printable surface ကို သတ်မှတ်ပြီး off-artboard layer များကို preview ထဲသို့ မထည့်ရ။
- 2D Mockup ၏ responsive preview behavior နှင့် export boundary ကို Editor public contract မှတစ်ဆင့် သတ်မှတ်မည်။

### 3D Mockup implementation rule

- 3D preview သည် `Editor2DMockupTemplate` ကို texture/content source အဖြစ် reuse လုပ်ပြီး 2D Mockup နှင့် တူညီသော layers, transforms, masks, rotations နှင့် template URL data ကို လက်ခံရမည်။
- 3D Mockup သည် 2D Mockup ကို အစားမထိုးဘဲ Editor ထဲတွင် ထပ်မံဖွင့်နိုင်သော သီးခြား preview panel ဖြစ်သည်။ လက်ရှိ implementation သည် supplied T-shirt SVG ၏ torso နှင့် sleeve pattern pieces ကို ချိတ်ဆက်ပြီး front/back shirt faces ပေါ်တွင် artwork ကို clip လုပ်ကာ CSS perspective/rotateX/rotateY ဖြင့် ပြသသော 3D-style preview prototype ဖြစ်သည်။ GLB/GLTF product renderer မဟုတ်သေးပါ။
- 3D Mockup သည် Canvas design snapshot/texture input ကို public mockup contract မှတစ်ဆင့်သာ လက်ခံရမည်။ Main Web App သည် 3D renderer internal state ကို တိုက်ရိုက်မသုံးရ။
- 3D model format, artwork surface mapping, camera controls, lighting/material, performance fallback နှင့် export format များကို 2D Mockup requirements သတ်မှတ်ပြီးနောက် သီးခြားဆုံးဖြတ်မည်။

### Current phase

- လက်ရှိလုပ်ဆောင်ရမည့်အဆင့်မှာ **SVG 2D Mockup integration နှင့် connected 3D-style preview** ဖြစ်သည်။
- Canvas ကို ဆက်လက် source of truth အဖြစ်ထားပြီး 2D နှင့် 3D preview နှစ်ခုစလုံးသည် တူညီသော `mockupLayers` နှင့် transform data ကို အသုံးပြုမည်။

### Active T-shirt SVG template

- `editor/assets/mockups/2d/tshirtpatten.svg` သည် user ပေးထားသော 3000 × 3500 T-shirt pattern ဖြစ်ပြီး lower half ရှိ Front/Back T-shirt paths နှစ်ခုအတွက် printable chest areas ကို Editor က သတ်မှတ်ထားသည်။
- R2 object key ကို `mockups/editor/templates/tshirtpatten.svg` အဖြစ် သတ်မှတ်ထားပြီး `NEXT_PUBLIC_R2_PUBLIC_URL` ရှိပါက Editor သည် R2 URL ကိုအသုံးပြုမည်။ မရှိသေးပါက `/editor/mockups/2d/tshirtpatten.svg` local fallback ကို အသုံးပြုမည်။
- `garment-panels.svg` ကို general/previous flat template အဖြစ် repository တွင်ထားသော်လည်း active Editor mockup source မဟုတ်တော့ပါ။
- Canvas menu တွင် `2D SVG Mockup` သည် default အနေဖြင့်ဖွင့်ထားပြီး `3D Mockup` ကို toggle လုပ်၍ connected preview အဖြစ် စမ်းသပ်နိုင်သည်။
- `Add Mockup` ဖြင့်ဖွင့်သော 3D Mockup သည် 2D SVG Mockup ကဲ့သို့ သီးခြား workspace node/box ဖြစ်ရမည်။ Canvas နှင့် connector line/end circles ပါရမည်၊ mockup header ကို drag လုပ်၍ node position ပြောင်းနိုင်ရမည်။
- `MockupArtwork` ၏ Front/Back menu, state, connector line နှင့် render block များကို main Editor UI မှ ဖယ်ရှားပြီးဖြစ်သည်။
