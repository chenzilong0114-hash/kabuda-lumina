# 01 架构师简报（Wave 1 工程脚手架与冻结契约）

- **智能体**：`route-b-architect`（Wave 1）
- **项目根目录**：`/Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio`
- **验收结论**：`npm install` 0 警告冲突完成；`npx tsc --noEmit` 严格模式零报错通过（Exit 0）。

---

## 一、已创建文件清单

| 文件路径 | 核心职责 |
| :--- | :--- |
| `package.json` | ESM (`"type": "module"`) 工程配置与脚本（`dev` / `dev:client` / `dev:server` / `typecheck` / `build`） |
| `vite.config.ts` | Vite 6 + React 插件 + Tailwind v4 插件，`/api` 代理至 `http://localhost:8787`，`worker.format: 'es'` |
| `tsconfig.json` | 严格 TypeScript 配置（覆盖 `src/` 与 `server/`，`strict: true`，`@/*` 路径别名） |
| `index.html` | 深色高奢工作台 HTML 入口（`zh-CN`，挂载 `/src/main.tsx`） |
| `src/index.css` | Tailwind v4 `@theme` 暗奢设计令牌（`#0e0f13` 黑曜石、`#15171e` 面板、`#1c1f29` 抬升层、`#292d3b` 细分割线、`#e6c27a` 香槟金）、棋盘格透明底与自定义滑块/滚动条 |
| `src/vite-env.d.ts` | Vite 客户端类型声明 |
| `.env.example` | Kabuda AI Studio BFF 环境变量模板（`KABUDA_API_KEY` / `KABUDA_BASE_URL` / `KABUDA_ORIGIN` / `KABUDA_VERIFY_SSL` / `PORT`） |
| `src/types/document.ts` | 冻结核心文档与领域模型（`WorkspaceMode`、`ToolId`、`BlendMode`、`LayerNode`、`TriZoneConfig`、`RelightConfig`、`ColorGuardMetrics`、`RoiBox`、`StagingCandidate`、`BrandAsset`、`StudioDocument` 及贵金属/布光预设常量） |
| `src/types/commands.ts` | 统一指令总线 `StudioCommand` 判别联合与 `CommandLogEntry`、`isAsyncTriggerCommand`、`summarizeStudioCommand` |
| `src/types/worker.ts` | Precision Web Worker 通信协议（`APPLY_TRIZONE_LOCK` / `COMPUTE_COLOR_GUARD` / `WARP_HOMOGRAPHY` / `DERIVE_PERCEPTION_MAPS` / `REFINE_MATTE`） |
| `src/types/index.ts` | 统一类型桶导出 |
| `src/store/studioStore.ts` | Zustand + Immer + Zundo（60 步撤销重做）核心状态树：含图层 CRUD/排序、ROI 与候选方案管理、预置高奢品牌资产柜（内联 SVG 占位图免破图）、Kabuda 余额与花销状态、统一 `dispatchCommand` 总线及 `registerAsyncCommandHandler` 异步桥接 |
| `src/services/apiClient.ts` | 全量类型化 BFF 客户端（覆盖 `/api/health`、`balance`、`models`、`generate`、`roi-wear`、`decompose-bg`、`perception`、`svg-promo`、`qa/judge`、`agent/plan`），内置超时取消与 `ApiClientError` |
| `docs/ARCHITECTURE_CONTRACT.md` | Wave 2 四个并行智能体的冻结接口规范、坐标不变量与文件归属隔离表 |

---

## 二、已安装核心依赖版本（实测验证）

| 依赖包 | 已安装版本 | 说明 |
| :--- | :--- | :--- |
| `react` / `react-dom` | `19.3.1` | React 19 运行时 |
| `typescript` | `5.9.3` | 稳定 5.9 严格类型检查 |
| `vite` / `@vitejs/plugin-react` | `6.4.6` / `4.7.0` | Vite 6 构建与 HMR |
| `tailwindcss` / `@tailwindcss/vite` | `4.3.5` | Tailwind CSS v4 零配置集成 |
| `pixi.js` | `8.24.0` | WebGL2 / WebGPU 高性能渲染管线 |
| `leafer-ui` / `@leafer-in/editor` | `2.3.5` / `2.3.5` | 矢量交互覆盖层与自由变换编辑器 |
| `zustand` / `immer` / `zundo` | `5.1.0` / `11.2.15` / `2.3.0` | 不可变状态管理与历史栈撤销重做 |
| `ag-psd` | `34.2.8` | 双向 `.psd` 分层导入导出 |
| `lucide-react` | `1.94.0` | 暗奢线性图标库 |
| `express` / `cors` / `dotenv` | `5.3.0` / `2.8.6` / `18.0.10` | Express 5 BFF 服务 |
| `tsx` / `concurrently` | `4.23.16` / `10.1.0` | TS 服务端热重载与前后端并行启动 |

---

## 三、冻结契约摘要与关键不变量

1. **双画布严格对齐公式**：`PixiStageEngine` 与 `EditorOverlayCanvas` 必须使用同一视口映射方程：
   `screenX = containerWidth / 2 + viewport.panX + (docX - doc.width / 2) * viewport.zoom`
2. **图层序与原点**：`document.layers[0]` 为最底层背景，末位为最顶层（UI 图层列表倒序渲染）；`LayerNode.transform` 采用文档像素左上角 `(0, 0)` 原点，顺时针角度 `rotation`（度）。
3. **颜色守卫（Color Guard ΔE₀₀）红绿灯标准**：`green <= 1.8`、`yellow <= 3.5`、`red > 3.5`（基于 `deltaE00LockedChroma`）。
4. **物理比例公式**：`pxPerMm = roiBox.bodyRefPx / roiBox.bodyRefMm`，`expectedJewelryPx = roiBox.jewelryMm * pxPerMm`。
5. **统一指令总线**：同步操作直接经 Immer 入 Zundo 历史栈；异步 AI / Lab 锁定命令（`TRIGGER_AI_SCENE`、`TRIGGER_AI_ROI_WEARING`、`TRIGGER_LAB_COLOR_LOCK`）入 `pendingAsyncCommands` 并通知 `registerAsyncCommandHandler` 注册的编排器，避免 store 与 worker/BFF 产生循环依赖。

---

## 四、Wave 2 各智能体精确集成指引

### 给 Agent 2（`gpu-canvas-engineer`）
- 归属文件：`src/engine/PixiStageEngine.ts`、`src/engine/relightFilter.ts`、`src/engine/EditorOverlayCanvas.ts`、`src/components/canvas/StudioViewport.tsx`。
- 严格遵循 `docs/ARCHITECTURE_CONTRACT.md` §3 的类与组件导出签名；PixiJS v8 请使用异步 `await app.init(...)` 和 `Filter` + `GlProgram`（不要用 v7 废弃构造方式）。
- `StudioViewport` 使用 `forwardRef` 暴露 `exportFlattenedPng()` 与 `fitToScreen()` 给 Agent 5。

### 给 Agent 3（`precision-worker-engineer`）
- 归属文件：`src/workers/precision.worker.ts`、`src/services/precisionClient.ts`、`src/services/psdBridge.ts`、`src/services/localAiMatting.ts`。
- 严格实现 `src/types/worker.ts` 与 `docs/ARCHITECTURE_CONTRACT.md` §4 的所有导出方法；Worker 内勿直接引用 `window`，使用局部最小 worker global 接口声明以确保 `tsc --noEmit` 零冲突。
- `applyTriZoneLock` 需使用可转移 `ArrayBuffer` 零拷贝传输，并输出真实 CIE Lab / CIEDE2000 与 Zone A PSNR 指标。

### 给 Agent 4（`kabuda-bff-engineer`）
- 归属文件：`server/index.ts`、`server/kabudaClient.ts`、`server/routes/kabuda.ts`、`server/routes/agent.ts`。
- 严格匹配 `src/services/apiClient.ts` 的全部 10 个路由及入参/出参结构；`express.json({ limit: '50mb' })` 以承载高分辨率 DataURL。
- 当 `KABUDA_VERIFY_SSL=false` 时正确放行 `39.96.211.22` 自签证书；当未配置 `KABUDA_API_KEY` 时返回结构完备的 `mode: 'mock'` 数据，保证离线演示与自动化测试零崩溃。

### 给 Agent 5（`studio-ui-engineer`）
- 归属文件：`src/main.tsx`、`src/App.tsx`、`src/hooks/useStudioOrchestrator.ts`、`src/components/layout/*`、`src/components/panels/*`、`src/components/matrix/*`。
- 通过 `useStudioStore` / `studioHistory` / `registerAsyncCommandHandler` 串接 UI、`StudioViewport`、`apiClient`、`precisionClient`、`psdBridge` 与 `localAiMatting`。
- 请勿修改 Wave 1 冻结契约文件；若需扩展局部 UI 状态，请留在组件内部或独立 UI slice 中。
