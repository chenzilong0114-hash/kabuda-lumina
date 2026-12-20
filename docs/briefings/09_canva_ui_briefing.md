# 09 Canva 对标极简多页套图工作台 + 常驻对话式 AI 视觉总监 UI 研发简报（Wave 4.2）

- **智能体**：Agent 09（`studio-ui-engineer` / Wave 4.2 Canva 多页套图与常驻 AI 助手前端负责人）
- **项目根目录**：`/Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio`
- **严格文件归属校验**：仅新增/修改 `src/App.tsx`、`src/components/*` 与本简报 `docs/briefings/09_canva_ui_briefing.md`；**零触碰** `server/*`、`src/types/*`、`src/store/*`、`src/services/*`、`src/engine/*` 与 `src/workers/*`。
- **工程验证结论**：
  - `npx tsc --noEmit` 全仓严格类型检查 **Exit 0 · 0 Errors**。
  - `npx vite build` 生产级打包编译 **Exit 0 · 0 Errors**。

---

## 一、产品体验升级理念：「大道至简 · 对标 Canva + 常驻 AI 设计总监沟通栏」

针对日常珠宝商家对传统专业 PS 密集滑块面板的畏难痛点，我们将默认前台体验全面重构为 **Canva 级极简成套电商设计工作流 + 右侧常驻对话式 AI 电商设计总监**：
1. **给产品图 → AI 自动免抠图识材质 → 对话卡片点选需求 → 一键生成 5 张高转化成套电商图**（`01 主图封面`、`02 微距工艺`、`03 佩戴上身`、`04 礼盒氛围`、`05 卖点海报`）。
2. **双轨零门槛精修**：既能像 Canva 一样在画布上**双击文字原地打字改价/改标题**、拖拽缩放图层、使用顶部上下文悬浮胶囊栏调光换色，也能直接在右侧聊天框用大白话吩咐 AI（如 *“把第5张价格改成 ¥1,680”*、*“第1张调亮一点换暖金光”*）实现跨页 ¥0 免重绘秒改。
3. **双版本 0ms 无损切换**：顶部栏提供醒目的 **`✨ 极简模式 (Canva)` | `🎛️ 专业精修 (PS)`** 切换开关；底层 PixiJS v8 WebGL2 + LeaferJS 双画布实例常驻不卸载，切回 `pro` 模式 100% 保留原有三区蒙版画笔、毫米尺标、候选卷帘、400% 微距镜与 PSD 分层桥接能力。

---

## 二、本次新增与升级的 UI 模块清单

| 文件路径 | 核心职责与交互亮点 |
| :--- | :--- |
| `src/components/TopBar.tsx` | 升级为清爽无压迫感的 Canva 风格顶栏：包含品牌标识、可点击重命名工程标题、醒目的 **`✨ 极简模式 (Canva)` \| `🎛️ 专业精修 (PS)`** 模式切换、中央 **`单张精修` \| `整套总览 (N张)`** 视图切换与撤销/重做按钮、右侧 Kabuda 网关状态胶囊、**`导出套图`** 主下拉按钮（支持 `一键导出整套 N 张 PNG` / `导出当前页 PNG` / `导出分层 .psd`）以及 **`💬 AI 设计助手`** 显隐开关 |
| `src/components/CanvaLeftDrawer.tsx` *(新增)* | 64px 极简四图标导航轨 + 256px 一键收起式资源抽屉：<br>1. **`风格模板`**：4 张高奢视觉风格卡片（`黑曜石高奢影棚` / `卡地亚暖金礼赞` / `清晨自然柔光` / `新中式东方雅韵`），支持一键应用本页或同步整套 + 4 大电商平台尺寸切换；<br>2. **`文字贴纸`**：一键置入大标题、卖点副标、`限时礼遇 ¥1,999` 香槟金价签胶囊及双金线矢量促销角标 SVG；<br>3. **`我的商品`**：拖拽上传商品自动抠图分析卡片 + **3 款内置一键体验珠宝样图**（`18K金四爪钻戒` / `925银南洋珍珠耳坠` / `铂金高冰翡翠吊坠`），免本地传图即可全链路体验；<br>4. **`套图页面`**：实时缩略图大纲列表，支持新增、克隆与删除套图页 |
| `src/components/CanvaFloatingBar.tsx` *(新增)* | 单页画布顶部居中智能上下文悬浮胶囊栏：<br>• **选中文字层**：`✏️ 改文字`、4 款高奢字体切换、字号 `-/+`、加粗/对齐、6 颗奢品快捷色点、底色标签开关、复制与删除；<br>• **选中商品主体层**：`💡 换光感`（4 宫格 2.5D 光效卡片 + `拖灯球自调方向`）、`✂️ 智能抠图`（本地 Worker ¥0 去底）、`缩小 / 放大`（中心锚点等比缩放）、绿色安心徽章 `✓ 细节与真金色准已保护`、`🔄 重画此页背景`；<br>• **选中背景或空白处**：`+ 上传换产品`、`🎨 换整页风格`、`🔤 加卖点文字`、`🔍 400% 放大检视` |
| `src/components/CanvasWorkspace.tsx` | 1. 新增 **画布原地双击文字编辑器（In-Place Double-Click Text Editor）**：双击任意 `vector_text` 图层或点击 `✏️ 改文字`，严格按冻结双画布坐标变换公式（§2.2）在图层上方弹出悬浮编辑框，回车/失焦派发 `UPDATE_TEXT_LAYER` 并计入 Zundo 撤销历史；<br>2. 保持底层 WebGL 双画布常驻，支持在单页精修与 `SuiteGridBoard` 整套故事板总览间 0ms 无闪烁切换 |
| `src/components/SuiteGridBoard.tsx` *(新增)* | **5 页套图故事板总览看板**（`canvaViewMode === 'suite_grid'`）：展示全部套图页的实时多层合成预览卡片、页码与角色标签（`首图封面` / `微距细节` / `真人佩戴` / `礼盒氛围` / `卖点海报`）、`✓ 细节零畸变 · 色准已锁定` 绿标、单张快捷下载、`"点此精准修改"` 跳转按钮以及顶部 **`一键打包下载全部 N 张 PNG`** 主按钮 |
| `src/components/SuiteFilmstrip.tsx` *(新增)* | Canva 单页模式底部多页胶片导航条（替代专业模式下复杂的 `RoiStagingBar`，`RoiStagingBar` 在 `pro` 模式完整保留）：直观展示 `[1 封面] [2 细节] [3 佩戴] [4 礼盒] [5 卖点] [+ 加一页]` 实时缩略图、复制/删除悬浮微按钮、`整套总览` 切换与画布缩放百分比控制 |
| `src/components/AgentChatSidebar.tsx` *(新增)* | **常驻右侧 360px 对话式 AI 电商设计总监（核心亮点）**：<br>• 顶部快捷上传与 `💎 钻戒样图体验` 栏；<br>• 支持 `welcome` 三步引导卡；<br>• 支持 **`analysis_form` 交互式企划确认卡**（展示透明抠图缩略图、品类与真金材质色准锁定选择器、工艺亮点标签、目标平台胶囊、4 大视觉风格胶囊、默认全选 5 张套图勾选胶囊、预填卖点标题与价格输入框，以及醒目金色按钮 **`🚀 确认需求，生成整套 5 张电商图`**）；<br>• 支持 **`suite_progress` 实时分步进度卡**（生成完毕自动打开整套 5 张总览看板并支持点击任一步骤直达该页精修）；<br>• 支持 **`edit_receipt` 免重绘秒改回执卡**（带一键撤销）与底部自然语言连续改图输入框 + 上下文快捷气泡 |
| `src/components/SuiteDocumentPreview.tsx` *(新增)* | 零 WebGL 开销的 1:1 比例 CSS 虚拟画板实时合成预览组件，精准映射底图、旋转缩放后的珠宝抠图、SVG 贴片与可编辑文字价签，供总览故事板、底部胶片条与左侧页面列表复用 |
| `src/components/suitePageRenderer.ts` *(新增)* | 封装 3 款内置珠宝样图资产、无戒纯净多风格高奢 SVG 场景底图合成器、原图真实像素宽高对齐的 5 页套图 `StudioDocument` 组装器、开箱即用 5 页 2.5D 钻戒演示套图生成器、长方形实拍图无畸变正方形标准化工具以及原画分辨率离屏 Canvas 2D 批量 PNG 渲染导出器 |
| `src/components/useStudioOrchestrator.ts` & `src/App.tsx` | 串联 `handleAnalyzeUploadedProduct`、`handleGenerateFullSuite`、`handleSendAgentChat`、`handleExportAllSuitePngs`、`handleExportSinglePagePng`、`handleApplyVisualStyle`、`handleResizePlatform` 与 `handleRegeneratePageBackdrop`；开箱自动挂载 5 页完整套图，并与 Agent 08 的 `/api/agent/analyze-product`、`/api/kabuda/generate-suite`、`/api/agent/chat`（含原图尺寸感知 `subjectPlacement`）无缝对齐，同时内置离线零故障兜底规划器 |
