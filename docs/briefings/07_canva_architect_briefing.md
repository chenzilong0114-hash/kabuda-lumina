# 07 Canva 多页电商套图与对话式 AI 视觉总监架构简报（Wave 4）

- **智能体**：Agent 07（`route-b-architect` / Wave 4 首席架构师）
- **项目根目录**：`/Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio`
- **验收结论**：
  - `npm run typecheck`（`npx tsc --noEmit`）全仓严格类型检查 **Exit 0 · 0 Errors**。
  - `npx tsx` 状态机多页同步、Zundo `undo/redo` 自动回写、克隆无 Proxy 报错与指令总线行为断言 **100% PASS**。
  - 现有引擎与 Pro 精修工作台代码（`PixiStageEngine`、`EditorOverlayCanvas`、`precisionClient`、`psdBridge`、`RightInspector` 等）保持 **100% 零改动向后兼容**。

---

## 一、本次修改与新增的契约文件清单

| 文件路径 | 核心变更职责 |
| :--- | :--- |
| `src/types/document.ts` | 新增 `UiEdition`（默认 `'canva'`）、`CanvaLeftTab`、`CanvaViewMode`、`SuiteRole`、`EcommercePlatform`、`VisualStyleId`、`JewelryCategory`、`ProductAnalysisBrief`、`AgentChatMessage`（含 `kind`、`quickReplies`、`progressItems`、`appliedCommandsSummary`）；在 `StudioDocument` 上扩展可选属性 `suiteRole?`、`pageTitle?`、`qualityBadge?`；同时冻结导出 `DEFAULT_SUITE_ROLES`、`SUITE_ROLE_SPECS`、`ECOMMERCE_PLATFORM_SPECS`、`VISUAL_STYLE_SPECS` 权威元数据字典 |
| `src/types/commands.ts` | 在 `StudioCommand` 统一指令总线中新增两条 ¥0 本地同步指令：`UPDATE_TEXT_LAYER`（支持画布双击就地改字与对话式修改价格/标题/字号/配色）和 `RESIZE_DOCUMENT`（支持切换电商平台画幅比例并自适应缩放图层），补齐 `summarizeStudioCommand` 中文摘要 |
| `src/store/studioStore.ts` | 保持 `state.document` 始终指向当前激活页 `suitePages[activePageIndex]`（确保 PixiJS + LeaferJS + Worker + PSD + Zundo 零改动无缝运行）；补齐 `uiEdition`、`canvaViewMode`、`canvaLeftTab`、`agentChatOpen`、`inlineEditingLayerId`、`suitePages`、`activePageIndex`、`productBrief`、`chatMessages`（预置 AI 珠宝视觉总监欢迎消息）、`suiteGenerating` 状态与全部操作方法；新增 Zundo `subscribe` 同步守卫确保 `undo/redo` 亦实时回写 `suitePages` |
| `src/services/apiClient.ts` | 在完整保留原有 10 个接口方法不变的前提下，扩展 `AgentLayerSummary.textData?` 供对话 Agent 感知现有文字内容，并新增 3 个核心强类型接口：`analyzeProductImage`（`POST /api/agent/analyze-product`）、`generateSuiteBackdrops`（`POST /api/kabuda/generate-suite`）、`sendAgentChat`（`POST /api/agent/chat`） |
| `docs/CANVA_AGENT_CONTRACT.md` | 冻结 Wave 4 并行开发契约文档，明确 Agent 08（`server/*`）与 Agent 09（`src/components/*`、`src/App.tsx`）的文件归属边界、精确 DTO 签名、Live/Mock 双模降级策略及 5 页套图拼装规范 |

---

## 二、核心架构不变量与设计亮点

1. **零引擎侵入的多页别名同步机制（Active Page Aliasing）**
   - `state.document` 始终等于当前激活套图页 `suitePages[activePageIndex]`。
   - 所有文档变更（图层增删改、变换、布光、三区锁色、候选采纳、`dispatchCommand`）均在 Immer recipe 末尾原子调用 `syncActiveSuitePageInDraft(state)`，并通过 `useStudioStore.subscribe` 守护 Zundo `studioHistory.undo()` / `redo()`，杜绝切页丢修改或 Immer Proxy `structuredClone` 异常。
2. **对话式 Agent 与画布双击编辑共用同一 ¥0 指令总线**
   - 新增的 `UPDATE_TEXT_LAYER` 与 `RESIZE_DOCUMENT` 直接接入 `dispatchCommand`，既能支撑 Canva 模式画布双击就地编辑文字（`inlineEditingLayerId`），又能让 `POST /api/agent/chat` 在收到「把第 5 页卖点海报价格改成 ¥2,599」时跨页定位图层、零成本秒级改字并自动写入 Zundo 撤销栈。
3. **跨页语义感知快照**
   - `useStudioStore` 新增 `getPagesOverview()` 与 `getAllAgentPageSnapshots()`，`AgentLayerSummary` 携带 `textData`，使后端对话 Agent 能够精确读取每一页的标题、卖点与价签图层 ID，支持跨页指令跳转（`targetPageIndex`）与全套图重生成触发（`triggerSuiteGeneration` + `briefPatch`）。

---

## 三、下游并行智能体精确交接指引

### 给 Agent 08（`canva-bff-agent-engineer` · 仅修改 `server/*`）
- 请严格阅读 `docs/CANVA_AGENT_CONTRACT.md` §5，直接从 `../src/services/apiClient` 与 `../src/types/document` 导入请求/响应类型与规格常量（`ECOMMERCE_PLATFORM_SPECS`、`VISUAL_STYLE_SPECS`、`SUITE_ROLE_SPECS`、`DEFAULT_SUITE_ROLES`）。
- 在 `server/` 实现以下 3 条新路由（保持原有 10 条路由 100% 兼容）：
  1. `POST /api/agent/analyze-product`：实盘调用 Kabuda 视觉模型识别珠宝品类/贵金属/尺寸/工艺卖点并生成 `ProductAnalysisBrief`；无 Key 或离线时走智能中文规则识别秒回 `mode: 'mock'`。
  2. `POST /api/kabuda/generate-suite`：按 `brief.platform` 尺寸与 `brief.styleId` 视觉风格并发生成 5 大角色（主图封面、微距工艺、佩戴上身、礼盒氛围、卖点海报）的高奢底图、主体推荐坐标 `subjectPlacement`、匹配 2.5D 布光预设 `recommendedRelightPreset` 及可编辑矢量文案 `suggestedTexts`（离线模式生成 5 张差异化杂志级高奢 SVG DataURL 场景底图）。
  3. `POST /api/agent/chat`：支持多轮自然语言对话（跨页识别 `targetPageIndex`、优先生成 ¥0 本地 `UPDATE_TEXT_LAYER` / `ADD_TEXT_LAYER` / `APPLY_RELIGHT_PRESET` / `UPDATE_TRIZONE` / `RESIZE_DOCUMENT` 指令，或通过 `triggerSuiteGeneration: true` + `briefPatch` 触发整套图风格/平台切换重生成）。

### 给 Agent 09（`canva-suite-ui-engineer` · 仅修改 `src/App.tsx` 与 `src/components/*`）
- 请严格阅读 `docs/CANVA_AGENT_CONTRACT.md` §6：
  1. 默认启动 `uiEdition === 'canva'`，顶部导航栏提供醒目的 **`✨ Canva 套图模式` / `🛠 Pro 精修工作台`** 一键切换开关（切回 `pro` 完整呈现原有专业工作台且共享当前激活页文档）。
  2. Canva 模式采用「左侧折叠抽屉（模板风格 / 文字组件 / 上传抠图 / 页面大纲）+ 中央悬浮上下文工具栏 & 双画布工作区（支持双击 `vector_text` 图层弹出对齐坐标的就地输入框 + 单页/5图网格总览切换 + 底部套图胶片条）+ 右侧常驻 AI 珠宝视觉总监对话侧边栏（`agentChatOpen`）」。
  3. 上传实拍图或点击欢迎卡片「一键体验 18K 钻戒套图解析」时，先走本地 Web Worker 零成本抠图与法线深度推导，再调用 `apiClient.analyzeProductImage` 弹出交互式 `analysis_form` 简报确认卡；点击「一键生成套图」调用 `apiClient.generateSuiteBackdrops` 组装 5 页分层可编辑 `StudioDocument` 并写入 `replaceSuitePages(docs, 0)`。
