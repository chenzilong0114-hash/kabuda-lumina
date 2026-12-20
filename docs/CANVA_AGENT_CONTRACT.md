# Lumina Jewelry Studio (Route B) — Wave 4 Canva Multi-Page Suite & Conversational Agent Contract

> **Status**: FROZEN in Wave 4 by Agent 07 (`route-b-architect`)  
> **Goal**: Upgrade Lumina Jewelry Studio with a **default Canva-Benchmark Multi-Page E-Commerce Suite Experience + Persistent Conversational AI Design Director Sidebar**, while preserving **100% backwards compatibility** with all Wave 1–3 GPU Canvas (`PixiStageEngine`), LeaferJS Overlay (`EditorOverlayCanvas`), Precision Web Worker (`precisionClient`), PSD Bridge (`psdBridge`), and **Pro Mode** retouching panels.

---

## 1. Wave 4 Module Ownership Map (Zero File Conflicts)

| Agent | Owned Paths | Must NOT Modify |
| :--- | :--- | :--- |
| **Agent 07 (`route-b-architect`)** *(Completed)* | `src/types/document.ts`, `src/types/commands.ts`, `src/store/studioStore.ts`, `src/services/apiClient.ts`, `docs/CANVA_AGENT_CONTRACT.md`, `docs/briefings/07_canva_architect_briefing.md` | `src/engine/*`, `src/workers/*`, `src/components/*`, `server/*` |
| **Agent 08 (`canva-bff-agent-engineer`)** | `server/index.ts`, `server/agentOrchestrator.ts`, `server/kabudaClient.ts`, `server/modelRouter.ts`, plus any new `server/*.ts` module (e.g. `server/suiteDirector.ts`) | `src/*`, `docs/ARCHITECTURE_CONTRACT.md`, `docs/CANVA_AGENT_CONTRACT.md` |
| **Agent 09 (`canva-suite-ui-engineer`)** | `src/App.tsx`, `src/components/*` (existing components + new `src/components/canva/*` or `src/components/*.tsx`) | `src/types/*`, `src/store/studioStore.ts`, `src/services/apiClient.ts`, `src/engine/*`, `src/workers/*`, `server/*` |

---

## 2. Core Architectural Invariants (100% Engine & Pro-Mode Compatibility)

### 2.1 Active Page Aliasing (`state.document === state.suitePages[state.activePageIndex]`)
- `useStudioStore.getState().document` is **always** the active page's `StudioDocument`.
- `PixiStageEngine`, `EditorOverlayCanvas`, `CanvasWorkspace`, `RightInspector`, `LayersAndBrandPanel`, `RoiStagingBar`, `psdBridge`, and Zundo (`studioHistory.undo()` / `redo()`) operate on `state.document` with **zero engine changes**.
- Every document mutation inside `studioStore.ts` (including `dispatchCommand`, layer CRUD, relight/triZone tweaks, and Zundo `undo`/`redo` via store subscription guard) automatically synchronizes `state.document` back into `state.suitePages[state.activePageIndex]`.
- Switching between **`uiEdition === 'canva'`** (default) and **`uiEdition === 'pro'`** preserves the exact same `suitePages`, `activePageIndex`, `document`, `productBrief`, and `chatMessages` without data loss.

### 2.2 Dual-Canvas Inline Text Coordinate Mapping
When `inlineEditingLayerId !== null` in Canva Mode, the HTML `<textarea>` inline editor overlay MUST position itself over the active `vector_text` layer using the frozen Wave 1 dual-canvas transform:

```ts
screenX = containerWidth / 2 + viewport.panX + (layer.transform.x - doc.width / 2) * viewport.zoom;
screenY = containerHeight / 2 + viewport.panY + (layer.transform.y - doc.height / 2) * viewport.zoom;
effectiveFontSizePx = layer.textData.fontSize * layer.transform.scaleY * viewport.zoom;
```

On commit (`Blur` or `Cmd/Ctrl + Enter`), dispatch via the Unified Command Bus so Zundo history records the edit cleanly:
```ts
dispatchCommand(
  {
    type: 'UPDATE_TEXT_LAYER',
    layerId: inlineEditingLayerId,
    patch: { text: draftText },
  },
  'ui',
);
setInlineEditingLayerId(null);
```

---

## 3. Canonical Domain Types (`src/types/document.ts` & `src/types/commands.ts`)

### 3.1 Canva Suite & Brief Types (`src/types/document.ts`)
- `UiEdition = 'canva' | 'pro'` (default `'canva'`)
- `CanvaLeftTab = 'templates' | 'text' | 'uploads' | 'pages' | null` (default `'templates'`)
- `CanvaViewMode = 'single' | 'suite_grid'` (default `'single'`)
- `SuiteRole = 'hero_cover' | 'macro_detail' | 'model_wearing' | 'gift_scene' | 'promo_poster' | 'custom'`
- `EcommercePlatform = 'taobao_1_1' | 'xiaohongshu_3_4' | 'amazon_white' | 'douyin_9_16'`
- `VisualStyleId = 'obsidian_luxury' | 'cartier_warm' | 'natural_morning' | 'oriental_jade'`
- `StudioDocument` extensions:
  - `suiteRole?: SuiteRole`
  - `pageTitle?: string`
  - `qualityBadge?: string`
- Shared frozen lookup tables exported from `src/types/document.ts`:
  - `DEFAULT_SUITE_ROLES` (all 5 core roles in order)
  - `SUITE_ROLE_SPECS` (Chinese titles, descriptions, default 2.5D relight preset per role)
  - `ECOMMERCE_PLATFORM_SPECS` (`width`, `height`, `aspectRatio`, Chinese labels per platform: `1024×1024`, `1080×1440`, `1024×1024`, `1080×1920`)
  - `VISUAL_STYLE_SPECS` (`labelZh`, `subtitleZh`, `accentHex`, `surfaceHex`, `relightPreset`, `promptDirective`)
- `ProductAnalysisBrief` & `AgentChatMessage`: defined in `src/types/document.ts` (and `AgentChatMessage` is also re-exported from `src/services/apiClient.ts`).

### 3.2 New ¥0 Local `StudioCommand` Variants (`src/types/commands.ts`)
In addition to all 18 Wave 1 commands, `StudioCommand` now supports two synchronous ¥0 Canva commands handled natively by `useStudioStore.getState().dispatchCommand`:
1. `UPDATE_TEXT_LAYER`:
   ```ts
   {
     type: 'UPDATE_TEXT_LAYER';
     layerId: string;
     name?: string;
     patch: Partial<TextLayerData>;
   }
   ```
   Updates `text`, `fontSize`, `color`, `fontFamily`, `fontWeight`, `align`, `backgroundColor`, `padding`, `borderRadius`, etc. in-place on an existing `vector_text` layer without losing z-order or layer ID.
2. `RESIZE_DOCUMENT`:
   ```ts
   {
     type: 'RESIZE_DOCUMENT';
     width: number;
     height: number;
     rescaleLayers?: boolean; // default true
   }
   ```
   Resizes the active document and proportionally repositions/scales layers when switching e-commerce platform ratios.

---

## 4. Store State & Actions Reference (`src/store/studioStore.ts`)

| State / Action | Signature | Behavior & Notes |
| :--- | :--- | :--- |
| `uiEdition` / `setUiEdition` | `'canva' \| 'pro'` | Default `'canva'`. Switching clears `inlineEditingLayerId`. |
| `canvaViewMode` / `setCanvaViewMode` | `'single' \| 'suite_grid'` | Default `'single'`. `'suite_grid'` shows all suite pages in an overview matrix. |
| `canvaLeftTab` / `setCanvaLeftTab` | `CanvaLeftTab` | Default `'templates'`. Pass `null` to collapse the Canva left drawer. |
| `agentChatOpen` / `setAgentChatOpen` | `boolean` | Default `true`. Controls right conversational AI Design Director sidebar visibility. |
| `inlineEditingLayerId` / `setInlineEditingLayerId` | `string \| null` | Default `null`. Set on double-clicking a `vector_text` layer in Canva Mode. |
| `suitePages` / `activePageIndex` | `StudioDocument[]` / `number` | Default `[initialDoc]` and `0`. Always synced with `state.document`. |
| `switchSuitePage(index)` | `(index: number) => void` | Syncs current `document` into `suitePages[activePageIndex]`, switches `activePageIndex` & `document` synchronously. |
| `getSyncedSuitePages()` | `() => StudioDocument[]` | Returns `suitePages` guaranteed to have `activePageIndex` reflecting latest `state.document`. |
| `replaceSuitePages(pages, activeIdx?)` | `(pages: StudioDocument[], activeIdx?: number) => void` | Atomically replaces the entire multi-page suite and activates `activeIdx` (default `0`). |
| `addBlankOrClonedSuitePage(opts?)` | `(opts?: { cloneCurrent?: boolean; suiteRole?: SuiteRole; pageTitle?: string }) => number` | Clones active page with fresh IDs by default (`cloneCurrent !== false`) or creates a clean studio + product cutout page when `cloneCurrent: false`. Activates and returns new page index. |
| `deleteSuitePage(index)` | `(index: number) => void` | Deletes page at `index` (if only 1 page remains, resets to default document so `suitePages.length >= 1` always holds). |
| `updateSuitePageAt(index, updater)` | `(index: number, updater: StudioDocument \| ((doc: StudioDocument) => StudioDocument)) => void` | Updates any page in `suitePages` (streaming background updates or cross-page edits); also updates `state.document` if `index === activePageIndex`. |
| `productBrief` / `setProductBrief` / `patchProductBrief` | `ProductAnalysisBrief \| null` | Holds the structured jewelry analysis brief edited in the chat confirmation form. |
| `chatMessages` / `appendChatMessage` / `updateChatMessage` / `clearChatMessages` | `AgentChatMessage[]` | Pre-seeded with `INITIAL_WELCOME_CHAT_MESSAGE` from the AI Jewelry Design Director. |
| `suiteGenerating` / `setSuiteGenerating` | `boolean` | Default `false`. True while the 5-page suite generation pipeline is running. |
| `getPagesOverview()` | `() => SuitePageOverview[]` | Builds `pagesOverview` payload directly for `apiClient.sendAgentChat`. |
| `getAgentDocumentSnapshot(pageIdx?)` | `(pageIdx?: number) => AgentDocumentSnapshot` | Returns snapshot (including `textData` on text layers!) for active page or `pageIdx`. |
| `getAllAgentPageSnapshots()` | `() => AgentDocumentSnapshot[]` | Returns snapshots of all `suitePages` so `/api/agent/chat` can target layers on any page. |

Also exported from `src/store/studioStore.ts`:
- `createDefaultProductBrief()` — instant 18K diamond ring `ProductAnalysisBrief` for 1-click demo.
- `SAMPLE_RING_SVG`, `SAMPLE_PENDANT_SVG`, `SAMPLE_EARRING_SVG`, `STUDIO_VELVET_BG_SVG`.

---

## 5. Agent 08 (`server/*`) Exact BFF Contracts

All 10 existing Wave 1–3 endpoints (`/api/health`, `/api/kabuda/balance`, `/api/kabuda/models`, `/api/kabuda/generate`, `/api/kabuda/roi-wear`, `/api/kabuda/decompose-bg`, `/api/kabuda/perception`, `/api/kabuda/svg-promo`, `/api/qa/judge`, `/api/agent/plan`) MUST remain 100% intact.

Agent 08 MUST add the following **3 endpoints** in `server/` importing request/response types directly from `../src/services/apiClient` and domain specs from `../src/types/document`:

### 5.1 `POST /api/agent/analyze-product`
- **Request**: `AnalyzeProductRequest` (`imageDataUrl`, optional `cutoutDataUrl`, `alphaMaskDataUrl`, `normalMapDataUrl`, `depthMapDataUrl`, `preferredPlatform`, `preferredStyleId`, `hintText`, `model`)
- **Response**: `AnalyzeProductResponse` (`ok`, `mode`, `model`, `brief: ProductAnalysisBrief`, `directorSummary`, `quickReplies`, `costCny`, `latencySec`)
- **Implementation Rules**:
  - **`live` mode** (`KABUDA_API_KEY` configured): Send image to Kabuda VLM (`gem-4-hydrogen` / `claude-sonnet-5`) requesting strict JSON matching `ProductAnalysisBrief` fields. Always populate `brief.productCutoutUrl = req.cutoutDataUrl || req.imageDataUrl`, `brief.productNormalUrl = req.normalMapDataUrl`, `brief.productDepthUrl = req.depthMapDataUrl`, `brief.productAlphaMaskUrl = req.alphaMaskDataUrl`, `brief.selectedRoles = [...DEFAULT_SUITE_ROLES]`, `brief.platform = req.preferredPlatform ?? 'xiaohongshu_3_4'`, `brief.styleId = req.preferredStyleId ?? 'obsidian_luxury'`. Fall back gracefully to mock analyzer on upstream error.
  - **`mock` mode** (no API key or demo): Inspect `req.hintText` / DataURL substrings (e.g. pendant/铂金/PT950 vs earring/玫瑰金 vs default 18K diamond ring) and return a realistic, luxury Chinese `ProductAnalysisBrief` + warm `directorSummary` + 3–4 `quickReplies`, `costCny: 0`.

### 5.2 `POST /api/kabuda/generate-suite`
- **Request**: `GenerateSuiteRequest` (`brief: ProductAnalysisBrief`, `roles?: SuiteRole[]`, `model?: string`, `resolution?: '1K' | '2K' | '4K'`)
- **Response**: `GenerateSuiteResponse` (`ok`, `mode`, `model`, `platform`, `styleId`, `pages: GeneratedSuiteBackdropItem[]`, `costCny`, `latencySec`)
- **Implementation Rules**:
  - Resolve canvas `(width, height, aspectRatio)` from `ECOMMERCE_PLATFORM_SPECS[brief.platform]` and style cues from `VISUAL_STYLE_SPECS[brief.styleId]`.
  - Generate one `GeneratedSuiteBackdropItem` per role in `req.roles ?? brief.selectedRoles` (preserving role order):
    1. `hero_cover` (`01 主图封面`): Luxury pedestal/spotlight backdrop; centered hero `subjectPlacement` (~52% canvas width); top brand/collection headline + bottom subtle craft subtitle in `suggestedTexts`.
    2. `macro_detail` (`02 微距工艺`): Caustic bokeh macro stage; enlarged `subjectPlacement` (~74% canvas width, slight artistic angle `-8°` or zoom focus); craft callout badges (`brief.craftHighlights`) in `suggestedTexts`.
    3. `model_wearing` (`03 佩戴上身`): Clean anatomical model backdrop matching `brief.category` (hand fingers for `ring`/`bracelet`, ear profile for `earring`, collarbone neckline for `necklace`); anatomically positioned `subjectPlacement` scaled proportionally to `brief.estimatedSizeMm`; minimal editorial caption in `suggestedTexts`.
    4. `gift_scene` (`04 礼盒氛围`): Haute joaillerie open velvet box / silk ribbon atmosphere matching `brief.styleId`; cushion-centered `subjectPlacement`; gifting tagline in `suggestedTexts`.
    5. `promo_poster` (`05 卖点海报`): High-converting e-commerce campaign layout backdrop with clean typography safe-zone; upper/right `subjectPlacement`; full editable `suggestedTexts` including `brief.suggestedHeadline`, `brief.suggestedSellingPoints` bullets, and highlighted pill `brief.suggestedPrice` (`backgroundColor`, `padding`, `borderRadius`).
  - **`live` mode**: Call Kabuda image generation (`req.model ?? 'banana-3'`) in bounded concurrency for clean scene/model backdrops (`no random distorted jewelry text, empty center stage for product composite`), falling back per-page to bespoke luxury SVG DataURL backdrop if any single call fails.
  - **`mock` mode**: Deterministically synthesize 5 distinct, art-directed multi-stop gradient & geometric luxury SVG DataURL backdrops tailored to `(brief.styleId, brief.platform, role)` so all 5 pages look visually distinct, cohesive, and magazine-grade offline!

### 5.3 `POST /api/agent/chat`
- **Request**: `AgentChatRequest` (`message`, `history`, `activePageIndex`, `pagesOverview`, `documentSnapshot`, `productBrief`, optional `allPageSnapshots`, `previewDataUrl`, `model`)
- **Response**: `AgentChatResponse`:
  ```ts
  {
    ok: boolean;
    mode: 'live' | 'mock';
    model: string;
    reply: string;
    targetPageIndex?: number;
    commands: StudioCommand[];
    triggerSuiteGeneration?: boolean;
    briefPatch?: Partial<ProductAnalysisBrief>;
    quickReplies: string[];
    costCny: number;
    latencySec?: number;
  }
  ```
- **Multi-Intent Conversational Rules (Both `live` LLM & `mock` Rule Planner)**:
  1. **Target Page Resolution**: Detect page references in `req.message` (e.g., `"第2页"` / `"第二张"` / `"微距"` → page with `macro_detail` or index `1`; `"佩戴"` / `"第3页"` → `model_wearing`; `"礼盒"` / `"第4页"` → `gift_scene`; `"海报"` / `"第5页"` / `"最后一页"` → `promo_poster`; `"封面"` / `"主图"` / `"第1页"` → `hero_cover`). If matched, set `targetPageIndex` and resolve layer IDs against `req.allPageSnapshots?.[targetPageIndex] ?? req.documentSnapshot`!
  2. **¥0 Copy & Price & Typography Edits**:
     - *"把价格改成 ¥2,599"* → find `vector_text` layer containing `¥` or price digits (or create one if missing) → emit `UPDATE_TEXT_LAYER` (`patch: { text: '¥2,599' }`) + `briefPatch: { suggestedPrice: '¥2,599' }`.
     - *"把标题改成「七夕挚爱 · 18K 星耀钻戒」"* → find primary headline `vector_text` layer → emit `UPDATE_TEXT_LAYER`.
     - *"字号调大 / 换成香槟金 / 居中对齐"* → emit `UPDATE_TEXT_LAYER` modifying `fontSize`, `color`, `align`.
  3. **¥0 Relight, Metal Color Guard & Aspect Ratio Edits**:
     - Lighting / mood requests (*"换成黑卡金属冷光"*, *"增加钻石星芒火彩"*, *"暖一点"*) → emit `APPLY_RELIGHT_PRESET` / `UPDATE_RELIGHT` / `SET_ADJUSTMENTS`.
     - Precious metal lock (*"锁成 PT950 铂金 / 18K 玫瑰金"*) → emit `UPDATE_TRIZONE` + `TRIGGER_LAB_COLOR_LOCK` + `briefPatch: { detectedMetal }`.
     - Aspect ratio / platform resize on current page (*"把当前页改成小红书 3:4 / 抖音 9:16"*) → emit `RESIZE_DOCUMENT` using `ECOMMERCE_PLATFORM_SPECS`.
  4. **Full Suite Generation / Style Regeneration**:
     - *"开始生成套图"* / *"换成卡地亚暖金风重新生成整套图"* / *"改成天猫 1:1 重新出一套"* → return `triggerSuiteGeneration: true`, `briefPatch` (updated `styleId` / `platform`), `commands: []`, and an enthusiastic director `reply`.
  5. Always populate `quickReplies` with 3–4 context-aware next actions in Chinese.

---

## 6. Agent 09 (`src/components/*`, `src/App.tsx`) UI & Orchestration Contract

### 6.1 Dual-Edition Shell (`uiEdition === 'canva'` vs `'pro'`)
- **Default Edition on Load**: `uiEdition === 'canva'` (`agentChatOpen === true`).
- **Top Header Mode Switcher**:
  - Render a prominent pill toggle in the top bar: **`✨ Canva 套图模式`** vs **`🛠 Pro 精修工作台`**.
  - When switched to **`pro`**, render the full existing Wave 2–3 high-density workbench (`LeftToolbar` + `CanvasWorkspace` with `RoiStagingBar` + `RightInspector` + `LayersAndBrandPanel`), plus a subtle floating button or toggle to open `AgentChatSidebar` or switch back to `canva` at any time (and show the `suitePages` switcher badge if `suitePages.length > 1`!).
  - When in **`canva`** (default):
    1. **Left Canva Icon Rail + Collapsible Resource Drawer (`canvaLeftTab`)**:
       - `templates`: Visual style cards (`VISUAL_STYLE_SPECS`) + E-commerce platform cards (`ECOMMERCE_PLATFORM_SPECS`) + 1-click Demo Suite presets.
       - `text`: 1-click Canva typography blocks ("添加高奢主标题", "添加工艺卖点副标题", "添加香槟金促销价签胶囊") dispatching `ADD_TEXT_LAYER`.
       - `uploads`: Drag-and-drop jewelry photo upload zone (triggers auto-matting + AI Product Analysis!) + pre-seeded `brandAssets` jewelry SKUs for 1-click product analysis.
       - `pages`: Vertical list of `suitePages` with role badges, add/clone/delete buttons.
    2. **Center Canva Stage**:
       - **Contextual Floating Toolbar** above the canvas:
         - Always shows `[ 单页画布 | 套图网格总览 (N) ]` toggle (`canvaViewMode`), Undo/Redo (`studioHistory`), and Color Guard status badge (`ΔE00 ≤ 1.8 零偏色守护`).
         - When a `vector_text` layer is selected: inline Font Family selector, Font Size `- / +`, Color swatches (`#f4e3be`, `#ffffff`, `#e6c27a`, `#15171e`, `#d79685`), Bold toggle, Alignment, `"双击或点此改字"` button (`setInlineEditingLayerId(selectedLayer.id)`), and Delete button.
         - When a raster/`jewelry_subject` layer is selected: 1-click Relight preset pills (`RELIGHT_PRESETS`), quick scale `- / +`, and 1-click Local Cutout button.
       - **Canvas Body**:
         - In `'single'` view: keep `<CanvasWorkspace ref={viewportRef} />` mounted (hide `RoiStagingBar` in Canva mode to keep the stage clean and airy like Canva!) + overlay `<InlineTextEditorOverlay />` for double-click in-place text editing.
         - In `'suite_grid'` view: render an interactive responsive grid of all `getSyncedSuitePages()` cards showing live composite previews (CSS/SVG/Canvas preview of layers & text), `pageTitle`, `suiteRole` tag, `qualityBadge`, and `"点击精编此页"` (`switchSuitePage(idx)` + `setCanvaViewMode('single')`).
       - **Bottom Canva Page Filmstrip**:
         - Compact horizontal page bar showing `01 主图封面` .. `05 卖点海报` thumbnails, active gold border, `+ 新增页` (`addBlankOrClonedSuitePage()`), and hover duplicate/delete icons.
    3. **Right Persistent Conversational AI Agent Sidebar (`agentChatOpen`)**:
       - Renders `chatMessages` chronologically with auto-scroll:
         - `kind === 'welcome'`: Welcome card + **"✨ 一键体验 18K 钻戒套图解析"** CTA + **"📤 上传珠宝实拍图"** button + `quickReplies`.
         - `kind === 'analysis_form'`: **Interactive Product Brief Card** editing `useStudioStore.productBrief` via `patchProductBrief(...)`:
           - Cutout preview thumbnail + editable `productName`, `detectedMetal` preset selector, `estimatedSizeMm`, editable `suggestedHeadline` & `suggestedPrice`.
           - Platform pills (`ECOMMERCE_PLATFORM_SPECS`) & Visual Style selector cards (`VISUAL_STYLE_SPECS`).
           - Checkboxes for the 5 `DEFAULT_SUITE_ROLES` (`selectedRoles`).
           - Primary Champagne-Gold CTA button: **"✨ 一键生成 N 张高奢电商套图"**.
         - `kind === 'suite_progress'`: Live step-by-step progress card (`progressItems`) with clickable page pills.
         - `kind === 'edit_receipt'`: Applied command summary pills (`appliedCommandsSummary`) + 1-click `"撤销修改"` (`studioHistory.undo()`).
       - Bottom Chat Composer: text input + image upload attachment icon + Send button.

### 6.2 End-to-End Suite & Chat Execution Flows in UI Orchestrator
1. **On Product Upload or 1-Click Demo Analysis**:
   - Run `extractJewelryMatteLocally(imageUrl)` (¥0 Web Worker) + `precisionClient.derivePerceptionMapsFromUrl(cutoutDataUrl)` (¥0 Web Worker) to get real transparent `cutoutDataUrl`, `alphaMaskDataUrl`, `normalMapDataUrl`, `depthMapDataUrl`.
   - Call `apiClient.analyzeProductImage({ imageDataUrl, cutoutDataUrl, alphaMaskDataUrl, normalMapDataUrl, depthMapDataUrl, ... })`.
   - Call `setProductBrief(res.brief)`, `recordSpend(res.costCny)`, and `appendChatMessage({ role: 'assistant', kind: 'analysis_form', content: res.directorSummary, quickReplies: res.quickReplies })`.
2. **On "一键生成套图" (`generateSuiteFromBrief`)**:
   - Set `setSuiteGenerating(true)` and append a `kind: 'suite_progress'` message initialized from `brief.selectedRoles`.
   - Call `apiClient.generateSuiteBackdrops({ brief, roles: brief.selectedRoles, model: selectedImageModel })`.
   - For each `item` in `res.pages`, assemble a full `StudioDocument`:
     - `width: item.width`, `height: item.height`, `suiteRole: item.role`, `pageTitle: item.pageTitle`, `qualityBadge: item.qualityBadge ?? 'ΔE00 ≤ 0.8 · 色准绿灯'`
     - `relight`: `{ enabled: true, ...(RELIGHT_PRESETS[item.recommendedRelightPreset as Exclude<BuiltinRelightPresetName, 'custom'>] ?? RELIGHT_PRESETS.studio_softbox) }`
     - `triZone`: `{ ...DEFAULT_TRIZONE_CONFIG, metalPreset: brief.detectedMetal }`
     - `layers`:
       1. `background` raster layer (`imageDataUrl: item.backdropImageUrl`, scaled to fill `item.width × item.height`)
       2. `jewelry_subject` raster layer (`imageDataUrl: brief.productCutoutUrl`, `originalImageDataUrl: brief.productCutoutUrl`, `normalMapUrl: brief.productNormalUrl`, `depthMapUrl: brief.productDepthUrl`, `alphaMaskUrl: brief.productAlphaMaskUrl`, `realWidthMm: brief.estimatedSizeMm`, `transform: item.subjectPlacement`)
       3. `vector_text` layers mapped from `item.suggestedTexts` (editable via double-click or Agent Chat!)
   - Call `replaceSuitePages(builtDocs, 0)`, update the `suite_progress` message items to `'done'`, append a follow-up completion tip with `quickReplies`, and set `setSuiteGenerating(false)`.
3. **On Conversational Chat Send (`handleSendAgentChat`)**:
   - Append user message (`role: 'user', kind: 'plain'`).
   - Call `apiClient.sendAgentChat({ message, history: chatMessages, activePageIndex, pagesOverview: getPagesOverview(), documentSnapshot: getAgentDocumentSnapshot(), allPageSnapshots: getAllAgentPageSnapshots(), productBrief })`.
   - If `res.briefPatch`, call `patchProductBrief(res.briefPatch)`.
   - If `res.targetPageIndex !== undefined && res.targetPageIndex !== activePageIndex`, call `switchSuitePage(res.targetPageIndex)` (and `setCanvaViewMode('single')` if in grid view so the user sees the target page!).
   - If `res.commands.length > 0`, execute `const entries = dispatchCommandBatch(res.commands, 'agent')` and append assistant reply with `kind: 'edit_receipt'`, `appliedCommandsSummary: entries.map((e) => e.summary)`, `quickReplies: res.quickReplies`.
   - If `res.triggerSuiteGeneration`, append assistant reply and automatically invoke `generateSuiteFromBrief()` using the updated `useStudioStore.getState().productBrief ?? createDefaultProductBrief()`!
