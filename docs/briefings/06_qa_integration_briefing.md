# 06 全栈集成审计与端到端验收简报（Wave 3）

- **智能体**：Agent 06（`qa-integration-engineer` / Wave 3 首席 QA 与全栈集成工程师）
- **项目根目录**：`/Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio`
- **最终上线裁定**：**GO — 零错误通过全部静态类型、生产构建、算法回归与端到端代理联调验收**

---

## 一、跨模块深层接缝审计结论

本次 Wave 3 审计覆盖全部 9 个核心模块接缝：`CanvasWorkspace.tsx`、`useStudioOrchestrator.ts`、`PixiStageEngine.ts`、`jewelryRelightFilter.ts`、`EditorOverlayCanvas.ts`、`precisionClient.ts`、`psdBridge.ts`、`apiClient.ts` 与 `server/index.ts`（含 `kabudaClient.ts` / `modelRouter.ts` / `agentOrchestrator.ts`）。

| 审计维度 | 审计项 | 初始状态 | 修复与加固结果 | 验收 |
|---|---|---|---|---|
| **React 19 StrictMode 生命周期** | `PixiStageEngine` 双挂载/瞬时卸载是否会造成 WebGL 上下文泄漏或 `app.renderer` 空指针崩溃 | 存在 3 处隐患：① `app.init` 回退重试复用同一 `Application` 实例；② `destroy()` / `render()` 未显式校验 `app.renderer` 存在性；③ `CanvasWorkspace.tsx` 未捕获 `pixi.init()` 异常 | 新增 `_safeRender()` 与 `_safeDestroyApp()` 守护函数；WebGL 失败回退前检测 `_destroyed` 并实例化全新 `Application`；显式指定 `canvas.style.zIndex = '0'`；在 `CanvasWorkspace.tsx` 添加 `.catch()` 降级日志 | **PASS** |
| **双画布 1:1 视口与交互同步** | `EditorOverlayCanvas` 与 `PixiStageEngine` 拖拽/缩放/画笔同步 | ① `PixiStageEngine.syncViewport()` 更新坐标后未同步刷新渲染，存在 1 帧 Ticker 滞后；② 蒙版画笔在高倍缩放下按屏幕像素重分配 Leafer Canvas，存在高倍率内存尖峰；③ 窗口失焦时 `Space`/`Alt` 修饰键可能滞留 | ① `syncViewport()` 末尾同步调用 `_safeRender()` 实现 0 帧延迟锁步；② `_renderMaskPreview()` 改为文档尺度有界缓存（≤2048px）+ `scaleX`/`scaleY` 缩放 + `_maskDirty` 脏标记按需重绘；③ 在 `EditorOverlayCanvas` 与 `useStudioOrchestrator` 均监听 `window.blur` 自动释放修饰键与临时抓手 | **PASS** |
| **Web Worker 生产打包** | `precision.worker.ts` 是否在 `vite build` 中作为独立 ES Worker Chunk 打包入 `dist/` | 正常生成独立 chunk | 实测生成 `dist/assets/precision.worker-Cn6qoIw3.js`（**18.53 kB**，附带 SourceMap `124 kB`），主线程 `precisionClient.ts` 具备零拷贝 Transferable 通道与异步主线程安全回退 | **PASS** |
| **前后端 10 接口路由与契约** | `src/services/apiClient.ts` ↔ `server/index.ts` 全部路由与 DTO 类型一致性 | 全部 10 条路由路径、HTTP 方法与 TypeScript 请求/响应契约 100% 共享定义；发现 1 处紧凑 SVG 卡片布局溢出（`440×180` 贴片沿用 `1024×1024` 坐标） | 为 `server/kabudaClient.ts` 中 `buildLuxurySvgPromoTemplate()` 增加紧凑尺寸自适应布局分支（`width < 560 || height < 360`），兼顾 `440×180` 贴片与 `1024×1024` 全画幅海报零裁切零重叠 | **PASS** |
| **Kabuda 认证模型 ID 对齐** | `RoiStagingBar.tsx` / `studioStore.ts` 默认模型是否使用真实 Kabuda 模型 ID 而非旧别名 | 存在遗留别名：`studioStore.ts` 默认 `selectedImageModel: 'nano-banana-2'`；`RoiStagingBar.tsx` 列表中仍保留 `nano-banana-2` 且缺少 `muse-image` | `studioStore.ts` 默认值升级为真实旗舰 ID `'banana-3'`；`RoiStagingBar.tsx` 精选列表升级为 5 大认证模型：`banana-3`、`gpt-image-2.6-sunburst-特价`、`tt-image-2.6`、`doubao-seedream-5-5-261028`、`muse-image` | **PASS** |
| **演示模式本地算法体验闭环** | 感知推导、非破坏复锁、Agent 中文语义与蒙版模式联动 | 发现 4 处细节摩擦（见下节缺陷修复清单 #5–#8） | 全部完成精准修复并回归通过 | **PASS** |

---

## 二、本次审计发现并修复的问题清单（共 8 项）

1. **真实 Kabuda 模型 ID 替换旧别名**
   - 文件：`src/store/studioStore.ts`、`src/components/RoiStagingBar.tsx`
   - 修复：默认图像模型由 `'nano-banana-2'` 切换为真实 Kabuda 旗舰模型 `'banana-3'`；底部生成条精选列表替换为 `banana-3`、`gpt-image-2.6-sunburst-特价`、`tt-image-2.6`、`doubao-seedream-5-5-261028`、`muse-image`。
2. **PixiJS v8 React 19 StrictMode 生命周期加固与 0 帧延迟视口同步**
   - 文件：`src/engine/gpu/PixiStageEngine.ts`、`src/components/CanvasWorkspace.tsx`
   - 修复：新增 `_safeRender()` / `_safeDestroyApp()` 防护 `app.renderer` 未就绪或 StrictMode 中途销毁时的异常；回退重试使用全新 `new Application()`；`syncViewport()` 立即触发 `_safeRender()` 消除缩放平移 1 帧滞后；显式设置 `zIndex = '0'`；补齐 `pixi.init().catch(...)` 降级捕获。
3. **LeaferJS 蒙版覆盖层 O(1) 内存缩放 + `window.blur` 修饰键复位**
   - 文件：`src/engine/overlay/EditorOverlayCanvas.ts`、`src/components/useStudioOrchestrator.ts`
   - 修复：`_renderMaskPreview()` 限制底层画布最大边为 `2048px` 并改用 `scaleX`/`scaleY` 缩放及 `_maskDirty` 脏标记避免 1600% 缩放爆内存与无效重绘；补充 `window.blur` 监听防止切屏导致 `Space` 临时抓手卡死。
4. **Sobel-FFT 漂移配准对透明边缘残留 RGB 噪点的鲁棒性修复**
   - 文件：`src/workers/precisionAlgorithms.ts`（`estimateLayerDrift`）
   - 发现：回归测试中对含 `alpha = 8` 半透明残留 RGB 晕边的 PNG 抠图执行 `(+5, -3)` 平移配准时，`refGray` 未乘以 `reference` 自身 alpha 导致误报 `dx = -8.153`。
   - 修复：将 `refGray` 乘以 `reference` 自身的 `refAlpha`（绝不使用 `layer` 的 alpha，确保不引入伪边界峰值），对不透明参考图等价为 1.0 无损直通，对透明抠图误差直接从 `3.15px` 降至 **`0.001px`**（`-4.999, +2.999`）。
5. **自然语言 Agent 「放大镜」误触发 `MOVE_LAYER` 缩放缺陷**
   - 文件：`server/agentOrchestrator.ts`（`planCommandsLocally`）
   - 发现：端到端测试指令「开启 400% 微距放大镜」因「放大镜」包含子串「放大」，误匹配图层放大规则并额外派发 `MOVE_LAYER` 将戒指放大 12%。
   - 修复：将正则升级为 `放大(?!镜)`，实测「开启 400% 放大镜」仅触发 `TOGGLE_LOUPE`，而「把戒指放大一点」仍精确触发 `MOVE_LAYER`。
6. **演示模式下 3D 感知推导优先采用本地真实 Web Worker 算法**
   - 文件：`src/components/useStudioOrchestrator.ts`（`runPerceptionDerivation`）
   - 修复：仅在 Kabuda 实盘（`cloudRes.mode === 'live'`）时采用云端返回贴图；在演示/离线模式下自动走 `precisionClient.derivePerceptionMapsFromUrl()`，为任意上传珠宝实时计算像素对齐的 3D 法线与深度贴图。
7. **AI 合成图层二次锁色非破坏性数据源与候选同步**
   - 文件：`src/components/useStudioOrchestrator.ts`（`TRIGGER_LAB_COLOR_LOCK`）
   - 修复：对 `role === 'ai_composite'` 图层重新执行锁色时，始终以保留的未锁色原图 `originalImageDataUrl` 为输入，避免重复叠算失真并确保 `Raw → Locked ΔE₀₀` 指标真实准确；同时同步刷新关联候选缩略图与指标。
8. **紧凑尺寸 SVG 营销贴片自适应防溢出排版 + 蒙版区带宽联动**
   - 文件：`server/kabudaClient.ts`（`buildLuxurySvgPromoTemplate`）、`src/components/CanvasWorkspace.tsx`
   - 修复：为 `440×180` 等紧凑贴片尺寸新增专属响应式排版，杜绝副标题裁切与价格标签重叠；画布顶部蒙版画笔 `Zone A/B/C` 快捷切换同步更新 `edgeAbsorptionPx`（`2 / 6 / 12px`），与右侧控制塔完全一致。

---

## 三、精密色彩科学与 CV 算法回归验证（`npx tsx`）

对 `src/workers/precisionAlgorithms.ts` 执行全量确定性数值回归测试，所有断言 **100% 通过**：

| 测试项 | 验证指标与实测数据 | 判定 |
|---|---|---|
| D65 `sRGB ↔ CIELAB` 往返精度（含银/18K/玫瑰金/足金/翡翠） | 最大通道往返误差：**`0`（完全无损整数还原）** | **PASS** |
| Sharma et al. (2005) 标准 CIEDE2000 基准对（6 组） | 最大绝对误差：**`0.00004`**（阈值 `< 0.001`）；红绿灯分层 `green/yellow/red` 精准 | **PASS** |
| Alpha `< 16` 稀疏边缘噪点清理 | 清除 `972` 个半透明噪点像素（归零透明） | **PASS** |
| 细链条/细爪防侵蚀保护（`buildTriZoneMask`） | 2px 细链侵蚀 6px 时自动触发 `thinChainSafeguardTriggered = true`，保真率 100% | **PASS** |
| 三区高低频分离 + CIE Lab 色度锁（18K 金模拟暖偏色） | 彩度色差 ΔE₀₀：**`9.558 → 0.596`**（绿灯 `green`）；Zone A PSNR：**`18.063 dB → 39.464 dB`**（**+21.40 dB**）；耗时 `20.5ms` | **PASS** |
| Sobel-FFT 2D 相位相关亚像素配准 | 含晕边透明抠图 `(+5, -3)`：`dx = -4.999, dy = +2.999`（置信度 `0.895`）；不透明实景 vs 亚像素偏移 `(+4.25, -2.5)`：`dx = -4.081, dy = +2.486` | **PASS** |
| 8×8 射影单应性变换 / 2.5D 法线深度 / 本地抠图 / 物理比例 ROI / 羽化缝合 | 全部缓冲区长度、前景覆盖率（`0.247`）与物理换算（`10 px/mm` → `145px`）精确一致 | **PASS** |

---

## 四、端到端 Vite `/api` 代理 → Express BFF 联调冒烟测试

测试架构：临时子进程并行拉起 `npx tsx server/index.ts`（`:8787`）与 `npx vite --port 5173`（`:5173`），所有请求均发往 Vite 代理入口 `http://127.0.0.1:5173/api/*` 进行真实跨进程全链路验证，结束后通过 `finally` 信号优雅退出并由 `lsof` 确认端口 `8787` 与 `5173` 零残留。

| 序号 | 代理端点 | HTTP | 关键响应载荷验证 | 结论 |
|---|---|---|---|---|
| 0 | `GET /` (Vite 前端入口) | `200` | 返回 `index.html`（`738 bytes`），标题匹配 `Lumina Jewelry Studio` | **PASS** |
| 1 | `GET /api/health` | `200` | `ok: true`, `service: "lumina-jewelry-studio-bff"`, `kabudaBaseUrl: "https://39.96.211.22/v1"` | **PASS** |
| 2 | `GET /api/kabuda/models` | `200` | 返回完整 **11** 款认证模型目录，覆盖 `banana-3`、`gpt-image-2.6-sunburst-特价`、`tt-image-2.6`、`doubao-seedream-5-5-261028`、`muse-image`、`gem-4-hydrogen`、`claude-sonnet-5` | **PASS** |
| 3 | `GET /api/kabuda/balance` | `200` | `ok: true`, `mode: "mock"`, `currency: "CNY"`, `balance: 128.5` | **PASS** |
| 4 | `POST /api/kabuda/generate` | `200` | `model: "banana-3"`, 返回合法 `data:image/` 候选图 | **PASS** |
| 5 | `POST /api/kabuda/roi-wear` | `200` | `model: "banana-3"`, `effectiveScalePxPerMm: 10`, 返回整图与 ROI 裁切预览 | **PASS** |
| 6 | `POST /api/kabuda/decompose-bg` | `200` | 自动路由 `gpt-image-2.6-sunburst-特价`, 返回前景/空景底图/Alpha 掩膜 | **PASS** |
| 7 | `POST /api/kabuda/perception` | `200` | 返回法线贴图、深度贴图 DataURL 与主光源估计 | **PASS** |
| 8 | `POST /api/kabuda/svg-promo` | `200` | `model: "claude-sonnet-5"`, `viewBox="0 0 440 180"` 紧凑卡片有效无溢出（`1,343 bytes`） | **PASS** |
| 9 | `POST /api/agent/plan` | `200` | `model: "claude-sonnet-5"`, 全部规划为 ¥0 本地指令（`APPLY_RELIGHT_PRESET`, `UPDATE_RELIGHT`, `UPDATE_TRIZONE`, `TRIGGER_LAB_COLOR_LOCK`, `TOGGLE_LOUPE`），零误触发 `MOVE_LAYER` / 云端生图 | **PASS** |
| 10 | `POST /api/qa/judge` | `200` | `model: "gem-4-hydrogen"`, 返回结构 `97` / 色准 `95` / 光影 `91` / `ready: true` | **PASS** |
| 11 | 异常守卫（缺失参数 & 未知路由） | `400` / `404` | 返回标准 JSON 错误体（`INVALID_REQUEST` / `NOT_FOUND`） | **PASS** |

---

## 五、静态检查与生产构建包体遥测

- **TypeScript 严格类型检查**：`npm run typecheck`（`tsc --noEmit`）→ **Exit 0 · 0 Errors**
- **Vite 生产构建**：`npm run build`（`vite v6.4.6`）→ **Exit 0 · 3,091 modules · 5.86s**

| 产物文件 (`dist/`) | 原始体积 | Gzip 体积 | 说明 |
|---|---:|---:|---|
| `dist/index.html` | `0.60 kB` | `0.43 kB` | SPA 入口文档 |
| `dist/assets/index-CzxrZRuv.css` | `44.00 kB` | `8.04 kB` | Tailwind v4 暗黑高奢样式 |
| **`dist/assets/precision.worker-Cn6qoIw3.js`** | **`18.53 kB`** | — | **独立 ES Module Web Worker（全套色彩科学 + CV 引擎）** |
| `dist/assets/WebGLRenderer-0wa8ufsI.js` | `77.86 kB` | `21.26 kB` | PixiJS v8 WebGL2 渲染后端（按需加载） |
| `dist/assets/WebGPURenderer-PoDqDi5b.js` | `62.32 kB` | `17.90 kB` | PixiJS v8 WebGPU 后端（按需加载） |
| `dist/assets/RenderTargetSystem-CIx1csRI.js` | `54.55 kB` | `15.02 kB` | 渲染目标与离屏提取管线 |
| `dist/assets/browserAll-ByU3MfPJ.js` | `44.20 kB` | `11.48 kB` | 浏览器适配与加载器 |
| `dist/assets/CanvasRenderer-BpgmxKPM.js` | `17.94 kB` | `6.02 kB` | Canvas 2D 回退后端 |
| `dist/assets/webworkerAll-BEv75Eqc.js` | `15.71 kB` | `4.88 kB` | Worker 环境辅助模块 |
| `dist/assets/getTexelRangeBoxes-mlK83AsC.js` | `11.67 kB` | `3.09 kB` | 纹理滤镜边界计算 |
| `dist/assets/index-CtEmAWpH.js` | `1,455.85 kB` | `446.76 kB` | 主应用包（React 19 + Pixi Core + LeaferJS + ag-psd + Zustand） |

> **优化建议（非阻塞）**：当前主包 Gzip 为 `446.76 kB`（含 `pixi.js`、`leafer-ui` 与 `ag-psd`）。后续迭代若需进一步压缩首屏加载，可在 `vite.config.ts` 中通过 `manualChunks` 拆分 `vendor-pixi`、`vendor-leafer` 与懒加载 `ag-psd`。

---

## 六、标准启动与实盘切换命令

```bash
# 1. 进入工作区并安装依赖（首次）
cd /Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio
npm install

# 2. （可选）配置 Kabuda AI Studio 实盘网关 Key
cp .env.example .env
# 编辑 .env，填入 KABUDA_API_KEY=<你的密钥>（网关已默认指向 https://39.96.211.22/v1）

# 3. 一键启动全栈工作台（前端 :5173 + Express BFF :8787）
npm run dev

# 4. 生产校验命令
npm run typecheck
npm run build
```

---

## 七、最终上线裁定（Go-Live Verdict）

**结论：GO（批准发布与全链路演示）**。

Lumina Jewelry Studio（Route B）已完成 Wave 1–3 全部架构契约落地、跨模块接缝加固、精确色彩科学算法回归与 Vite→BFF 端到端联调；未配置 API Key 时即可零报错体验程序化 2.5D Au750 钻戒棚拍、实时 WebGL2 黑白卡重打光、Web Worker ΔE₀₀ 三区锁色、`.psd` 双向导入导出与 `⌘K` Agent 规划，填入 `KABUDA_API_KEY` 后无缝切换 Kabuda AI Studio 实盘生产。
