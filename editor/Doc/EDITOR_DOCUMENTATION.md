# MH Fashion Editor Documentation

## 2026-12-02 — Editor/Web folder separation စတင်ခြင်း

Editor ကို သီးခြား repository မလုပ်ဘဲ လက်ရှိ `mhfashion` repository အတွင်း `editor/` module အဖြစ် ခွဲထားရန် စတင်ပြင်ဆင်ခဲ့သည်။

### ပြောင်းထားသောအရာများ

- `apps/web/src/components/KittlCanvas.tsx` ကို `editor/src/components/KittlCanvas.tsx` သို့ ရွှေ့ထားသည်။
- `apps/web/src/components/EditorEditSidebar.tsx` ကို `editor/src/components/EditorEditSidebar.tsx` သို့ ရွှေ့ထားသည်။
- `editor/src/index.ts` ကို Main Web App ချိတ်ဆက်ရန် public entry point အဖြစ် ထည့်ထားသည်။
- `editor/src/contracts.ts` တွင် document, theme, save, export နှင့် change callbacks အတွက် public contract ထည့်ထားသည်။
- `editor/Plan/EDITOR_PLAN.md` တွင် Editor-specific plan ထည့်ထားသည်။

### လက်ရှိ limitation

လက်ရှိ checkout တွင် `KittlCanvas.tsx` က import လုပ်ထားသော Editor files အချို့ မရှိသေးပါ။ ထို့ကြောင့် ဒီအဆင့်သည် folder/boundary migration ဖြစ်ပြီး complete build integration မဟုတ်သေးပါ။ Missing dependencies ပြန်လည်ရရှိပြီးမှ import aliases, route adapter, tests နှင့် build ကို ပြန်ချိတ်ဆက်ပြီး စစ်ဆေးရမည်။

### မပြင်ထားသောအရာများ

Main Web App business logic၊ UI behavior နှင့် Editor feature implementation အသစ်များကို ဒီအဆင့်တွင် မပြင်ထားပါ။

## 2026-12-02 — Photo layer mask editing စတင်ခြင်း

### ပြင်ထားသော file

- `editor/src/components/KittlCanvas.tsx`

### ပြင်ထားသော behavior

- Photo layer ရွေးထားချိန်တွင် `Brush`, `Pencil`, `Eraser` ကို အလိုအလျောက် layer mask target သို့ route လုပ်သည်။ Mask မရှိလျှင် tool ကိုရွေးသည့်အချိန်တွင် mask အသစ်ဖန်တီးသည်။
- `Eraser` သည် photo source pixels ကို တိုက်ရိုက်မဖျက်ဘဲ mask ပေါ်တွင် hide stroke အဖြစ် သုံးသည်။ ထို့ကြောင့် original photo ကို မပျက်စီးစေသော non-destructive behavior ဖြစ်သည်။
- Mask ပေါ်တွင် foreground color အနက်ဖြင့် hide၊ အဖြူဖြင့် reveal လုပ်သည်။ Hide/Reveal အတွက် ထပ်ဆောင်း button copy မသုံးဘဲ color switch ကို source of truth အဖြစ်ထားသည်။
- `Pen`, `Shape`, `Gradient` တို့ကို photo layer ပေါ်တွင် vector geometry မရောစေရန် ဆက်လက်ပိတ်ထားသည်။

### Group behavior မှတ်တမ်း

လက်ရှိ `KittlCanvas.tsx` တွင် group, ungroup, child selection, linked layer နှင့် group transform ဆိုင်ရာ helper ခေါ်ဆိုမှုများ ရှိသော်လည်း `editor-layers` နှင့် rendering/model dependencies အများအပြား မရှိသေးပါ။ ထို့ကြောင့် Photoshop-style group transform နှင့် group child-edit behavior ကို complete ဟု မဆိုနိုင်သေးပါ။ Missing Editor source files ပြန်ရရှိပြီးမှ group hit-testing, transform scope, z-order preservation နှင့် undo transaction tests ကို စစ်ဆေးရမည်။

### Validation status

- `grep` ဖြင့် tool constants နှင့် photo pointer/tool-selection branches ရှိနေကြောင်း စစ်ဆေးပြီးဖြစ်သည်။
- `node --test tests/canvas-shell.test.cjs` ကို ယခု checkout တွင် `typescript` package မရှိခြင်းနှင့် missing Editor imports များကြောင့် မအောင်မြင်သေးပါ။
- Full runtime/build validation မလုပ်နိုင်သေးသောကြောင့် Photo mask rendering ကို source-level implementation အဖြစ်သာ မှတ်တမ်းတင်ထားသည်။

## 2026-12-02 — Photo Pen cutout နှင့် Text selection ပြင်ဆင်ခြင်း

### ပြင်ထားသော files

- `editor/src/components/KittlCanvas.tsx`
- `editor/src/components/EditorArtworkLayers.tsx`
- `editor/src/lib/editor-layers.ts`

### Photo Pen cutout

- Photo layer ပေါ်တွင် `Pen` tool ကို ခွင့်ပြုထားသည်။
- Closed Pen path ပြီးဆုံးသည့်အခါ `maskPaths` ထဲသို့ filled SVG path အဖြစ်သိမ်းပြီး mask ထဲတွင် black hide region အဖြစ် render လုပ်သည်။ ထို့ကြောင့် path အတွင်းရှိ မလိုသော photo အပိုင်းကို source image မဖျက်ဘဲ ဖျောက်နိုင်သည်။
- Open path ကို cutout မလုပ်ဘဲ path ကို close လုပ်ရန် notice ပြသည်။
- `maskPaths` ကို duplicate layer တွင်လည်း copy လုပ်ပြီး legacy layer data အတွက် renderer fallback ထည့်ထားသည်။

### Text selection/editing

- Text tool ဖြင့် canvas ပေါ်က pointer အောက်ရှိ text layer ကို hit-test လုပ်ပြီး တိုက်ရိုက် edit mode ဝင်နိုင်သည်။
- Existing text layer ပြန်ဖွင့်ချိန် caret ကို text အဆုံးသို့ထားသည်။
- Text editor height/line count ကို newline count တစ်ခုတည်းမသုံးဘဲ model ရဲ့ wrapped text metrics ဖြင့်တွက်ထားသည်။
- Editor controls ထဲက font/color ကိုနှိပ်သောအခါ text editor မပိတ်စေရန် related-target guard ထည့်ထားသည်။

### Validation status

- Supporting Editor model/rendering files များကို `editor/src/lib/` နှင့် `editor/src/components/` အောက်တွင် restore လုပ်ပြီး source-level wiring ပြီးစီးထားသည်။
- Full TypeScript/build test ကို မစနိုင်သေးပါ။ Current sparse environment တွင် `typescript` package နှင့် complete package installation မရှိသေးပါ။
- `maskPaths` serialization/export integration နှင့် browser interaction regression tests များကို next validation step အဖြစ်ထားသည်။

## 2026-12-03 — Pen cutout refinement နှင့် Text properties

### ပြင်ထားသော behavior

- Closed Pen cutout ပြီးနောက် Photo layer ပေါ်တွင် `Brush`/`Pencil`/`Eraser` ကိုရွေးလျှင် ရှိပြီးသား `maskPaths` များကို မဖျက်ဘဲ mask stroke အသစ်များအဖြစ် ဆက်လက်ပြင်နိုင်သည်။
- `Eraser` သည် original photo pixels ကို မဖျက်ပါ။ Eraser ၏ nib size, hardness, opacity, flow, spacing, angle နှင့် shape ကို mask hide stroke အဖြစ်သိမ်းသည်။ Foreground colour ကို white သို့ပြောင်းပြီး Brush/Pencil ဖြင့် ဆေးသုတ်ပါက cutout အတွင်း photo ကို ပြန်ဖော်နိုင်သည်။
- Legacy serialized layer တွင် `maskPaths` မပါသေးလျှင်လည်း Pen path append မလုပ်ခင် empty array fallback သုံးထားသည်။
- Text Adjustments တွင် font family, font size, colour, weight, style, left/center/right alignment, letter spacing, line height, wrap width, text transform, decoration နှင့် effects များကို selected text layer ပေါ်တွင် တိုက်ရိုက် update လုပ်နိုင်သည်။

### Validation status

- `git diff --check` နှင့် source grep ဖြင့် mask path fallback, eraser settings mapping, text update fields များကို စစ်ဆေးရန် ဆက်လုပ်နေသည်။
- Full TypeScript/build/browser regression မစနိုင်သေးပါ။ Current sparse checkout တွင် `typescript` package နှင့် complete dependency installation မရှိသေးသောကြောင့် `node --test tests/canvas-shell.test.cjs` သည် ဆက်လက် blocker ဖြစ်နေသည်။

## 2026-12-03 — First SVG 2D Mockup template ချိတ်ဆက်ခြင်း

### ပြင်ထားသော files

- `editor/assets/mockups/2d/garment-panels.svg`
- `editor/src/components/Editor2DMockupTemplate.tsx`
- `editor/src/components/KittlCanvas.tsx`
- `apps/web/public/editor/mockups/2d/garment-panels.svg`

### ပြင်ထားသော behavior

- Front, Back, Cap Front နှင့် Cap Back panel လေးခုပါသော SVG template တစ်ခုဖန်တီးထားသည်။
- Panel တစ်ခုချင်းစီတွင် `data-print-area` နှင့် print bounds metadata ပါရှိပြီး Canvas artwork ကို clip/scale လုပ်၍ printable area အတွင်း preview ပြသည်။
- Canvas options menu မှ `2D SVG Mockup` ကိုဖွင့်နိုင်သည်။ ယင်းသည် လက်ရှိ Legacy Front/Back Mockup ကို မဖျက်ဘဲ parallel preview အဖြစ် ပြသည်။
- `NEXT_PUBLIC_R2_PUBLIC_URL` သတ်မှတ်ထားပါက `mockups/editor/templates/garment-panels.svg` R2 object ကို ဖတ်မည်။ မသတ်မှတ်ရသေးပါက local public fallback ကို အသုံးပြုမည်။

### R2 status

Repository တွင် R2 public bucket convention နှင့် object key ကို ချိတ်ဆက်ပြီး local fallback ကို စမ်းသပ်နိုင်အောင် ထည့်ထားသည်။ လက်ရှိ sandbox တွင် Cloudflare R2 credentials သို့မဟုတ် `NEXT_PUBLIC_R2_PUBLIC_URL` မရှိသေးသောကြောင့် actual remote upload ကို မလုပ်နိုင်သေးပါ။ R2 credential/config ရရှိသည်နှင့် asset ကို `mockups/editor/templates/garment-panels.svg` သို့ upload လုပ်ရမည်။

## 2026-12-03 — Legacy Mockup ဖယ်ရှားခြင်းနှင့် 3D preview ချိတ်ဆက်ခြင်း

### ပြင်ထားသော files

- `editor/src/components/KittlCanvas.tsx`
- `editor/src/components/Editor3DMockupPreview.tsx`
- `editor/Plan/EDITOR_PLAN.md`

### ပြင်ထားသော behavior

- User ၏ latest instruction အရ Legacy `MockupArtwork` render block၊ Front/Back Mockup menu၊ mockup-specific state နှင့် Canvas-to-Legacy-Mockup connector logic များကို main Editor UI မှ ဖယ်ရှားထားသည်။ Canvas workspace dragging behavior ကို ဆက်လက်ထားသည်။
- `2D SVG Mockup` သည် default အနေဖြင့် ပြသပြီး `garment-panels.svg` template ၏ print areas ထဲသို့ Canvas layers ကို clip/scale လုပ်၍ render ပြသည်။
- `3D Mockup` toggle နှင့် closable preview panel ထည့်ထားသည်။ 3D preview သည် `Editor2DMockupTemplate` ကို reuse လုပ်ပြီး 2D mockup နှင့် တူညီသော layer data, transforms, mask state, rotations နှင့် template source ကို အသုံးပြုသည်။
- လက်ရှိ 3D implementation သည် CSS perspective/rotateX/rotateY အခြေခံ connected 3D-style preview prototype ဖြစ်ပြီး GLB/GLTF renderer မဟုတ်သေးပါ။

### Validation status

- Legacy mockup identifiers နှင့် render references များကို source grep ဖြင့် ဖယ်ရှားပြီးဖြစ်သည်။
- `git diff --check`, SVG metadata validation နှင့် existing regression test ကို ဆက်လက် run မည်။ Sparse checkout တွင် `typescript` package မရှိပါက test blocker အဖြစ် မှတ်တမ်းတင်မည်။

## 2026-12-04 — User-provided T-shirt SVG နှင့် shirt-shaped 3D mockup

### ပြင်ထားသော files

- `editor/assets/mockups/2d/tshirtpatten.svg`
- `apps/web/public/editor/mockups/2d/tshirtpatten.svg`
- `editor/src/components/Editor2DMockupTemplate.tsx`
- `editor/src/components/Editor3DMockupPreview.tsx`
- `editor/Plan/EDITOR_PLAN.md`
- `Doc/R2-STORAGE.md`

### ပြင်ထားသော behavior

- Active R2 template key ကို `mockups/editor/templates/tshirtpatten.svg` သို့ ပြောင်းထားသည်။ `NEXT_PUBLIC_R2_PUBLIC_URL` မရှိပါက local fallback သည် `/editor/mockups/2d/tshirtpatten.svg` ဖြစ်သည်။
- User ပေးထားသော SVG ၏ `viewBox="0 0 3000 3500"` နှင့် lower front/back T-shirt paths များအပေါ်တွင် 2D artwork print areas နှစ်ခု map လုပ်ထားသည်။
- 3D preview သည် 2D Mockup ကို အစားမထိုးဘဲ `3D Mockup` ကို ထပ်မံဖွင့်သောအခါ သီးခြား panel အဖြစ် ပေါ်လာသည်။ Supplied SVG pattern ၏ torso, left sleeve နှင့် right sleeve pieces ကို ချိတ်ဆက်ထားသော front/back shirt faces, fabric shading, neck/seam lines နှင့် perspective rotation/tilt controls ပါသော CSS/SVG T-shirt prototype ဖြစ်သည်။
- 3D T-shirt ၏ front/back artwork နှစ်ဖက်စလုံးသည် 2D mockup နှင့် တူညီသော `layers`, transforms, rotations နှင့် mask data ကို အသုံးပြုသည်။
- `Add Mockup` ကိုနှိပ်လျှင် 3D Mockup သည် 2D SVG Mockup ကဲ့သို့ workspace ထဲတွင် သီးခြား box/node အသစ်အဖြစ် ပေါ်လာသည်။ Canvas နှင့် mockup node များကြား accent-colored connector line နှင့် endpoint circles များ ရှိပြီး mockup header ကို drag လုပ်ကာ နေရာရွှေ့နိုင်သည်။

### Implementation boundary

- လက်ရှိ 3D သည် production GLB/GLTF cloth simulation မဟုတ်သေးပါ။ User ပေးထားသော SVG template ကို source silhouette/print mapping အဖြစ်သုံးထားသော interactive 3D-style preview ဖြစ်သည်။
- နောက်တစ်ဆင့်တွင် actual GLB model ရရှိပါက print-area node သို့ artwork texture projection နှင့် model-based camera/lighting ကို ဆက်လက်ချိတ်ဆက်နိုင်သည်။

### 2026-12-05 — Named SVG panel connection trial

- The revised SVG now names the four source paths `front-body`, `back-body`, `left-sleeve`, and `right-sleeve`.
- The live Web preview uses those panel roles to draw a connected torso-and-sleeves T-shirt silhouette for the 3D trial; the 2D view still loads the R2 SVG unchanged.
- The preview is deliberately still an SVG/CSS prototype. It does not claim a GLB mesh, UV unwrap, cloth simulation, or production-grade side geometry.


## 2026-12-04 — Live Web `/create` runtime integration fix

### ပြင်ထားသော files

- `apps/web/src/components/EditorCanvas.tsx`
- `apps/web/src/components/EditorMockupPreview.tsx`

### ပြင်ထားသော behavior

- ယခင် `/create` route သည် `editor/src/components/KittlCanvas.tsx` မဟုတ်ဘဲ Web App ထဲရှိ `EditorCanvas` အဟောင်းကို render လုပ်နေသောကြောင့် standalone editor ပြင်ဆင်ချက်များကို user မမြင်ရခြင်းကို အတည်ပြုပြင်ဆင်ထားသည်။
- လက်ရှိ live runtime ၏ `Add Mockup` သည် Canvas အတွင်းထည့်ထားသော preview မဟုတ်တော့ဘဲ workspace ထဲတွင် သီးခြား draggable Mockup node အဖြစ် render လုပ်သည်။ Canvas နှင့် Mockup ကြား accent dashed connector line နှင့် endpoint circles များကို node ရွှေ့ခြင်း၊ zoom နှင့် pan အလိုက် ပြန်တွက်ပေးသည်။
- Live mockup သည် စမ်းသပ်ရန် R2 ထဲတွင် တကယ်ရှိနေသော `mockups/t shirt patten.svg` key ကို URL-encoded ဖြင့် အသုံးပြုသည်။ `/editor/mockups/2d/tshirtpatten.svg` local fallback ကို မဖယ်ရှားသေးဘဲ R2 object မရနိုင်သောအခြေအနေတွင် ဆက်အသုံးပြုသည်။ `mockups/editor/templates/tshirtpatten.svg` သည် နောက်ပိုင်း canonical key အဖြစ်သာ မှတ်တမ်းတင်ထားသည်။

### Boundary status

- Public standalone `editor/src/index.ts` runtime export သို့ route ကို ပြောင်းခြင်းသည် alias/package resolution နှင့် `KittlCanvas` ၏ editor-local imports များကို သီးခြားအဆင့်အဖြစ် ဆက်လက်လုပ်ရမည်။ ယခု commit တွင် user မြင်နေရသော live `/create` runtime ကို အရင်ဆုံး အမှန်တကယ် ပြင်ထားပြီး standalone public runtime adapter မပြီးသေးကြောင်း ဖုံးကွယ်မထားပါ။

### Validation status

- `git diff --check` အောင်မြင်သည်။
- Sparse checkout တွင် `node_modules` မရှိသဖြင့် `npm run build --workspace=apps/web` ကို run မလုပ်နိုင်သေးပါ။


## 2026-12-04 — Mockup connector visual refinement

Live `/create` runtime ၏ Canvas–Mockup connector ကို dashed/အတုံးအတုံး line မဟုတ်ဘဲ တစ်ဆက်တည်း solid Bézier curve အဖြစ် ပြောင်းထားသည်။ Curve သည် node နှစ်ခု၏ endpoint များကို smooth အဖြစ် ချိတ်ဆက်ပြီး accent endpoint circles နှင့် theme color ကို ဆက်လက်အသုံးပြုသည်။


## 2026-12-04 — SVG Mockup options circle နှင့် separate 3D node

SVG Mockup node ၏ ညာဘက်တွင် Canvas node နှင့် style/interaction တူညီသော accent option circle ထည့်ထားသည်။ ၎င်းတွင် Grid မပါဘဲ `Add Mockup` တစ်ခုတည်းပါရှိပြီး နှိပ်လိုက်သောအခါ SVG Mockup အတွင်းမဝင်ဘဲ သီးခြား `3D Mockup` workspace node အသစ် ပေါ်လာသည်။ Canvas–SVG နှင့် SVG–3D ကြား connector များသည် node ရွှေ့သည့်အခါ လိုက်ပါသော solid curved Bézier lines နှင့် endpoint circles များဖြစ်သည်။


## 2026-12-05 — Real GLB garment viewer first pass

The live Web `EditorMockupPreview` now uses Three.js `GLTFLoader` in 3D mode. It loads `models/t-shirt.glb` from the public R2 origin, falls back to `apps/web/public/editor/mockups/3d/tshirt-oversized-base.glb`, and finally falls back to the connected SVG/CSS preview if both GLB URLs fail. The 2D mode continues to load the existing R2 SVG and its local fallback without modification.

The generated model is a valid 3.27 MB glTF 2.0 garment mesh with UVs and embedded PBR textures. The current first-pass export has one mesh/material, so the four supplied SVG IDs remain semantic panel references rather than claiming exact material separation. A later authoring pass is required for explicit front/back/sleeve UV regions, artwork texture projection, and a `PRINT_AREA` node. The viewer's rotation control and fallback states are implemented now; cloth simulation and exact Pacdora-level mapping are not yet claimed.


## 2026-12-05 — Canvas နှင့် Mockup box size တူညီအောင်ပြင်ခြင်း

Remote `main` ၏ Canvas source size `4500 × 5400` ကို source of truth အဖြစ်ယူပြီး Canvas aspect ratio `5:6` နှင့် width class `18.25rem` ကို SVG Mockup node နှင့် 3D Mockup node နှစ်ခုလုံးတွင် တူညီအောင် ပြင်ထားသည်။ ထို့ကြောင့် preview card ၏ width/height ratio နှင့် workspace node width သည် Canvas box နှင့် ကိုက်ညီသည်။


## 2026-12-05 — SVG Mockup grid နှင့် Canvas artwork path overlay

`Show Grid` ကို Canvas တစ်ခုတည်းတွင် မကန့်သတ်တော့ဘဲ SVG Mockup ၏ `front-body`, `back-body`, `left-sleeve`, `right-sleeve` paths အတွင်းတွင်ပါ clip လုပ်၍ ပြသထားသည်။ Canvas ၏ export artwork SVG ကို live snapshot အဖြစ်ယူပြီး အဆိုပါ SVG panel paths များပေါ်သို့ artwork overlay အဖြစ် map/clip လုပ်ထားသောကြောင့် Canvas ပေါ်က ဆွဲထားသော layer များသည် SVG Mockup printable paths ပေါ်တွင် preview ဖြစ်လာသည်။


## 2026-12-05 — Explicit drag-to-path Mockup placement

Canvas artwork သည် SVG Mockup သို့ အလိုအလျောက် မဝင်တော့ပါ။ User သည် `Move` tool ဖြင့် Canvas artwork ကို SVG Mockup ၏ `front-body`, `back-body`, `left-sleeve` သို့မဟုတ် `right-sleeve` path region ပေါ်သို့ ဆွဲပြီး pointer လွှတ်မှသာ placement ကို သိမ်းသည်။ Placement မရှိသေးလျှင် Mockup သည် source SVG နှင့် grid သာပြပြီး artwork မပြပါ။ သိမ်းထားသော panel နှင့် offset ကို SVG Mockup နှင့် 3D Mockup နှစ်ခုလုံးသို့ ပို့ပြီး 3D preview တွင်လည်း ထို path-relative artwork position ကို ပြသသည်။


## 2026-12-05 — Mockup artwork placement repositioning နှင့် 3D sync

SVG path ပေါ်သို့ artwork ကို drop ပြီးနောက် placement hit area ကို ထပ်မံ drag လုပ်၍ SVG Mockup အတွင်း offset နေရာကို ပြောင်းနိုင်သည်။ `offsetX`/`offsetY` ကို shared placement state အဖြစ်ထားသောကြောင့် SVG ပေါ်တွင် ပြောင်းထားသည့်နေရာသည် 3D Mockup overlay သို့ တစ်ပြိုင်နက် update ဖြစ်ပြီး 3D rotation အတိုင်း overlay လည်း လိုက်ပါသည်။


## 2026-12-05 — Mockup placement snapshot နှင့် original GLB surface

Canvas layer ကို hide/delete/visibility ပြောင်းသော်လည်း SVG Mockup ထဲသို့ drop လုပ်ပြီးသား artwork မပျောက်စေရန် drop အချိန်တွင် serialized `artworkSvg` ကို `MockupArtworkPlacement` ထဲသို့ snapshot သိမ်းထားသည်။ ထို့ကြောင့် Mockup သည် live Canvas layer visibility ကို မလိုက်တော့ဘဲ user ချထားပြီးသား artwork ကို ထိန်းသိမ်းထားသည်။

3D Mockup ၏ မူလမှန်ကန်သော GLB T-shirt garment shape ကို မပြောင်းဘဲ ဆက်လက်အသုံးပြုသည်။ Placement ရှိသောအခါ snapshot artwork ကို GLB preview ၏ rotation နှင့် panel-relative offsets အတိုင်း 3D surface ပေါ်တွင် ကပ်ပြသည်။ Placement မရှိသေးချိန်တွင် GLB garment သာ ပြသသည်။


## 2026-12-05 — SVG Mockup resize နှင့် GLB transform sync

SVG Mockup ပေါ်တွင် placed artwork hit area ကို drag လုပ်၍ နေရာရွှေ့နိုင်သကဲ့သို့ အောက်ညာဘက် resize handle ကို drag လုပ်၍ artwork အရွယ်အစားကို `0.2x` မှ `3x` အတွင်း ပြောင်းနိုင်သည်။ Placement ၏ `scale` သည် SVG Mockup နှင့် မူလ GLB 3D artwork projection နှစ်ခုလုံးတွင် တူညီစွာ အသုံးပြုသည်။ Canvas export snapshot ထဲရှိ layer တစ်ခုချင်းစီ၏ မူလ transform/scale/rotation များကို မပြောင်းဘဲထားသောကြောင့် SVG ပေါ်တွင် ပြထားသည့် layer အချင်းချင်းဆက်နွယ်မှုနှင့် 3D preview mapping ကို တစ်ခုတည်းသော placement transform ဖြင့် ထိန်းထားသည်။
