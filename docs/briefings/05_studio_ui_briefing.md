# 05 高奢珠宝工作台 UI 与交互编排简报（Wave 2）

- **智能体**：`studio-ui-engineer`（Agent 05 / Wave 2）
- **项目根目录**：`/Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio`
- **归属边界**：严格仅创建/编辑 `src/components/*`、`src/App.tsx`、`src/main.tsx` 及本简报 `docs/briefings/05_studio_ui_briefing.md`；零改动 `server/*`、`src/engine/*`、`src/types/*`、`src/store/*`、`src/services/*`、`src/workers/*`。
- **验收结论**：
  - `npx tsc --noEmit` 全仓库严格模式 **0 报错**（Exit 0）；
  - `npm run build`（Vite 6 + Tailwind v4 + PixiJS v8 + LeaferJS + Worker）生产打包 **0 报错**通过（4.66s）。

---

## 一、已交付模块清单

| 文件路径 | 核心职责与视觉/交互亮点 |
| :--- | :--- |
| `src/components/TopBar.tsx` | 44px 暗奢顶部工具条：Lumina 钻面徽标与可内联编辑工程名、`精修画布` \| `多图对比矩阵` 模式切换、Zundo 响应式撤销/重做计数（`useSyncExternalStore` 订阅 `useStudioStore.temporal`）、Kabuda 网关状态胶囊（实盘实时显示 `¥xxx.xx` 余额与会话消耗弹出面板；无 Key 时清晰展示 `演示模式 · 填写 Key 直连`）、图片 / `.psd` 导入、合并 PNG / 多层 `.psd` 导出及 `⌘K` AI Agent 快捷入口 |
| `src/components/LeftToolbar.tsx` | 50px 窄版 PS 风格左侧工具栏：完整集成 `V/M/B/R/L/T/H` 七大核心工具（香槟金左侧激活指示条 + 悬停键帽提示）、`\` A/B 卷帘对比开关、`Z` 400% 微距放大镜开关，以及底部 `100%` / `+` / `-` / `适应画布` 缩放微控件 |
| `src/components/CanvasWorkspace.tsx` | 同步双画布宿主组件（导出 `StudioViewportHandle`）：底层挂载 `PixiStageEngine`（WebGL2 GPU 渲染）、顶层挂载 `EditorOverlayCanvas`（LeaferJS 交互），通过 `ResizeObserver` 零抖动同步尺寸与 §2.1 冻结视口方程；内置拖放导入光晕、工具上下文微 HUD（三区笔刷涂抹/擦除/清空、毫米尺标 `px/mm`、ROI 物理换算、主光 XY）、**候选 Before/After 卷帘精审层**（可切换原饰品 vs 锁色 / AI Raw vs 锁色）、**400% 交互微距圆形放大镜**（支持 WebGL `sampleLoupePatch` 实时采样 + 对比/矩阵悬停检视），以及 **`多图对比矩阵` 视图**（按时间/ΔE₀₀/QA/成本排序、Raw/锁色切换、2/3/4 列密度与基准 SKU 锚点卡） |
| `src/components/RoiStagingBar.tsx` | InvokeAI 风格底部悬浮 ROI 与候选暂存抽屉（可折叠为胶囊）：支持 `ROI 佩戴` / `场景渲染` 模式切换、模型选择器（含 `banana-3 ¥0.27`、`gpt-image-2.6-sunburst-特价 ¥0.09`、`tt-image-2.6 ¥0.065`、`doubao-seedream-5-5-261028 ¥0.33` 并自动合并 `/api/kabuda/models` 动态目录）、`1K/2K/4K/8K` 分辨率切换、`饰品 XXmm · ROI 佩戴` + `ms` 耗时指标、快捷高奢配方与横向 `StagingCandidate` 暂存条（显示成本、耗时、ΔE₀₀ 徽标、QA 分数、`卷帘对比`、`采纳并执行高低频+色度锁`） |
| `src/components/RightInspector.tsx` | 右上三标签珠宝精修控制塔：<br>① **饰品锁 & 色准**：三区模式切换（`严格锁死` / `金属吸光 6px` / `宝石折射 12px`）、高频细节注入/LAB 色度锁/环境光亮度/过渡带宽滑块、6 款贵金属 D65 Lab 基准胶囊（`925银` / `18K金` / `18K玫瑰金` / `铂金` / `24K金` / `14K浅金`）、**CIEDE2000 ΔE₀₀ 红绿灯仪表盘**（严格对齐契约 §2.4：`≤1.8 绿` / `≤3.5 黄` / `>3.5 红`，并列展示 Raw vs 锁后色差及 Zone A PSNR 前后 dB）与一键 `执行高低频 + 色度锁`、`AI 质检（gem-4-hydrogen）` 报告卡；<br>② **2.5D 打光**：5 套奢品布光预设（`蒂芙尼冷调黑白卡` / `卡地亚暖金渐变` / `暗调丝绒勾边` / `自然窗光` / `钻戒微距火彩`）、可拖拽 2.5D 球面主光源定位盘、柔光箱/黑卡/勾边/锐度/色温/焦点/虚化/星芒滑块、`贵金属防偏色锁` 开关与 `生成 3D 法线 & 深度感知`（带双贴图缩略预览）；<br>③ **调色 & 排版**：非破坏曝光/对比/高光/阴影/饱和/色温/清晰度滑块及矢量文字字体/字号/字距/香槟金色板/对齐控制 |
| `src/components/LayersAndBrandPanel.tsx` | 右下双标签停靠面板：<br>① **图层栈**：Photoshop 倒序图层列表（可见性、锁定、缩略图、角色/毫米/3D法线标签、上移/下移、复制、删除、10 种混合模式与不透明度滑块）及快捷动作栏（`文字`、`AI 抠图` 0 成本本地 Worker、`拆底图` Layer 0 云端拆解、`SVG 贴片` 内联可编辑奢品促销贴片生成器）；<br>② **品牌资产柜**：预置多角度珠宝 SKU（标明真实 mm 与贵金属）及固定手模/耳廓模/锁骨模，支持本地上传自定义入库；点击即按当前标尺/ROI 毫米物理比例直接置入画布 |
| `src/components/CommandPaletteModal.tsx` | `Cmd/Ctrl + K` 自然语言画布 Agent 弹窗：调用 `/api/agent/plan`（`claude-sonnet-5` + `getAgentDocumentSnapshot()`），将规划出的 `StudioCommand[]` 队列逐条清晰标注 **`本地 0 成本`**（翡翠绿）或 **`云端 AI`**（香槟金），支持单步勾选与一键 `执行指令队列`，底部内置实时 `Command Bus` 审计日志 |
| `src/components/useStudioOrchestrator.ts` | 核心异步编排与快捷键 Hook：注册 `registerAsyncCommandHandler` 串接 `TRIGGER_AI_SCENE`、`TRIGGER_AI_ROI_WEARING`、`TRIGGER_LAB_COLOR_LOCK` 到 `apiClient` + `precisionClient`（自动执行 Tri-Zone 锁色并写入 `StagingCandidate`）；首屏自动装载 `createProceduralDemoDocument()` 2.5D 可重打光 Au750 四爪钻戒示例并同步网关余额/模型；提供图片/`.psd` 导入导出、本地抠图、拆底图、3D 感知、QA 质检与全局 PS 快捷键 |
| `src/components/ToastHost.tsx` | 暗奢悬浮非阻塞通知栈（区分 info / success / warning / error） |
| `src/App.tsx` & `src/main.tsx` | 根布局与 React 19 挂载入口，全屏 `100vw × 100vh` 零滚动高密度工作台 |

---

## 二、全局 Photoshop 级快捷键映射

| 快捷键 | 绑定动作 | 说明 |
| :---: | :--- | :--- |
| `V` | 选择与自由变换 (`select`) | 8 控制点缩放、旋转、智能磁吸辅助线 |
| `M` | ROI 局部生成框 (`roi`) | 自动展开底部 ROI 抽屉并切至 `ROI 佩戴` 模式 |
| `B` | 三区蒙版画笔 (`mask_brush`) | 配合画布顶部微 HUD 切换涂抹/擦除/笔刷半径 |
| `R` | 毫米物理尺标 (`caliper`) | 两点标定真实物理 `px/mm` |
| `L` | 2.5D 黑白卡打光球 (`relight`) | 在画布 360° 虚拟穹顶实时拖拽主光源 |
| `T` | 矢量文字排版 (`text`) | 点击画布落点生成可编辑奢品文字层 |
| `H` / 按住 `Space` | 抓手平移 (`hand`) | 松开 `Space` 自动恢复先前工具 |
| `\` | 切换 A/B 卷帘对比 | 经 Command Bus 记录（`SET_SPLIT_WIPE`） |
| `Z` | 切换 400% 微距放大镜 | 经 Command Bus 记录（`TOGGLE_LOUPE`） |
| `⌘K` / `Ctrl+K` | 呼出/关闭自然语言 Agent 弹窗 | 输入框聚焦时同样可用，`Esc` 关闭 |
| `⌘Z` / `⇧⌘Z` (`Ctrl+Y`) | Zundo 历史撤销 / 重做 | 顶部栏实时显示步数 |
| `⌘0` / `⌘1` / `+` / `-` | 适应画布 / 100% / 放大 / 缩小 | 滚轮缩放以鼠标光标为中心零漂移锚定 |

---

## 三、给 Wave 3 联调验收（Agent 6）的 UI 与集成说明

1. **双画布挂载对齐**：`CanvasWorkspace` 直接挂载 `src/engine/gpu/PixiStageEngine.ts` 与 `src/engine/overlay/EditorOverlayCanvas.ts`（DOM 钩子 `data-testid="lumina-dual-canvas-host"`），并在切换至 `多图对比矩阵` 时保持底层 WebGL 上下文常驻避免重新初始化闪屏。
2. **首屏 2.5D 示例场景**：首次挂载时通过 `createProceduralDemoDocument()` 加载 1024×1024 玄武岩丝绒底图 + 含 `Au750` 刻纹与像素对齐法线/深度/Alpha 贴图的 18K 钻戒，并清空初始历史栈使撤销步数从 `0` 起计；拖动画布打光球或右侧 2.5D 打光面板预设可立即观测 WebGL2 实时高光变化。
3. **色准红绿灯阈值对齐**：右侧 ΔE₀₀ 仪表盘严格遵循冻结契约 §2.4 与 Precision Worker 的输出判定（`green <= 1.8`、`yellow <= 3.5`、`red > 3.5`），保证 UI 视觉档位与 `ColorGuardMetrics.status` 100% 一致。
4. **离线演示全链路可用**：未配置 `KABUDA_API_KEY` 时，点击底部「生成候选」、右侧「AI 质检（gem-4-hydrogen）」、图层栏「拆底图 / SVG 贴片」及 `⌘K` Agent 规划均可走 BFF Mock 模式与本地 Precision Web Worker 无报错闭环演示。
