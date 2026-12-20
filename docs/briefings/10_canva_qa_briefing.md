# 10 Canva 双模多页套图全栈集成审计与在线联调验收简报（Wave 4.3）

- **智能体**：Agent 10（`qa-integration-engineer` / Wave 4.3 首席 QA 与全栈集成工程师）
- **项目根目录**：`/Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio`
- **在线联调环境**：现网热重载运行中的 Vite 前端代理（`http://localhost:5173`）与 Express 5 `tsx watch` BFF（`http://localhost:8787`）（全程零中断、零杀进程）
- **最终上线裁定**：**GO — 全仓严格类型检查 0 Error、生产级 Vite 打包 0 Error、Agent 08 ↔ Agent 09 跨模块接缝缺陷全部清零、现网 13 条 BFF 接口与多页 Zundo 原子撤销回归 100% PASS**

---

## 一、Agent 08 (`server/*`) ↔ Agent 09 (`src/components/*`) 核心接缝审计结论

本次 Wave 4.3 深度审计覆盖了并行开发的后端视觉总监模块（`server/suiteDirector.ts`、`server/kabudaClient.ts`、`server/agentOrchestrator.ts`、`server/index.ts`）、前端 Canva 多页套图与常驻对话模块（`useStudioOrchestrator.ts`、`AgentChatSidebar.tsx`、`CanvaLeftDrawer.tsx`、`CanvaFloatingBar.tsx`、`SuiteGridBoard.tsx`、`SuiteDocumentPreview.tsx`、`SuiteFilmstrip.tsx`、`suitePageRenderer.ts`、`CanvasWorkspace.tsx`）以及底层状态与渲染引擎（`studioStore.ts`、`PixiStageEngine.ts`、`EditorOverlayCanvas.ts`）。

| 重点核查接缝 | 核查结果与深层发现 | 加固与修复状态 | 验收 |
| :--- | :--- | :--- | :---: |
| **1. 5 页套图 `subjectPlacement` 与 `suggestedTexts` 几何对齐** | ① 后端 `server/suiteDirector.ts` 的 `probeImageDimensionsFromDataUrl` + `computeTopLeftSubjectPlacement` 能够精准解析 PNG (`IHDR`) / JPEG (`SOF`) / WebP / SVG 抠图的真实宽高（如 `1024×1024` 或 `512×512`），按左上角 `(0,0)` 原点做旋转中心反推补偿，5 页缩放比 `scaleX === scaleY` 零畸变且 `suggestedTexts` 全部处于画幅安全区内；<br>② 发现客户端启动演示套图与离线兜底生成器 `suitePageRenderer.ts` (`buildClientSuiteBackdropItems`) 中：`01 主图封面` 与 `04 礼盒氛围` 的居中单行标题固定使用了 `x = 0.1 * w`，且 `02 微距工艺` (`-6°`) / `03 佩戴上身` (`-8°`) 未做左上角旋转中心偏移补偿。 | 在 `src/components/suitePageRenderer.ts` 新增 `computeCenteredTextX`（基于中英文字符像素宽度计算居中 `x`）与 `computeRotationCompensatedTopLeft`（旋转中心三角补偿），使开箱演示套图与 BFF `/api/kabuda/generate-suite` 输出的排版几何 **100% 像素级对齐**。 | **PASS** |
| **2. Canva 画布双击文字原地编辑 (`inlineEditingLayerId`)** | `EditorOverlayCanvas` 本身未发射双击回调，由 `CanvasWorkspace.tsx` 的 `handleStageDoubleClick` 接管，但审计发现 **3 处真实交互隐患**：<br>① 原逻辑先判断 `selectedLayer.type === 'vector_text'` 即直接打开该层，导致当已选中标题层 A（或处于 `relight` / `hand` 工具下点击未改选层）再双击价签层 B（甚至双击空白处）时，会错误打开标题层 A；<br>② 原碰撞框采用粗略字数估算且忽略了 `layer.transform.rotation` 旋转逆变换；<br>③ 当悬浮 `<textarea>` 打开时，用户点击回 LeaferJS 画布完成编辑可能因底层指针默认事件拦截而不触发 `blur`，导致编辑框滞留不提交。 | 在 `src/components/CanvasWorkspace.tsx` 重构为：<br>① 基于离屏 Canvas 2D `ctx.measureText` + `letterSpacing` + `padding` 精确测算文本框宽高，并按逆旋转矩阵 `(cosR, sinR)` 优先在顶层至底层逆序命中当前鼠标下的真实 `vector_text` 图层（自动切回 `select` 工具并激活 `inlineEditingLayerId`）；<br>② 在 `stageHostRef` 增加 `onPointerDownCapture` 守卫，编辑态下点击画布任意位置强制触发 `inlineTextareaRef.current?.blur()`，确保 100% 可靠提交 `UPDATE_TEXT_LAYER` 并关闭浮层。 | **PASS** |
| **3. `sendAgentChat` 跨页 `targetPageIndex` 切换顺序与多页 Zundo 撤销安全** | ① `useStudioOrchestrator.ts` 中 `handleSendAgentChat` 的执行顺序已正确保证：**先执行 `switchSuitePage(res.targetPageIndex)`，再执行 `dispatchCommandBatch(res.commands, 'agent')`**，因此 *“把第 5 页的价格改成 ¥1,299”* 能准确修改第 5 页的价签层；<br>② **捕获重大跨页撤销覆写缺陷**：`studioStore.ts` 中 Zundo `StudioTemporalSlice` 原先仅快照 `{ document, selectedLayerId }` 而未包含 `{ suitePages, activePageIndex }`！当用户切页（手动点击胶片条或由 AI 跨页改价触发切页）后按 `⌘Z` 撤销时，Zundo 会把上一页的 `document` 恢复到当前 `activePageIndex`，紧接着 `subscribe` 同步守卫会把第 1 页文档直接写进 `suitePages[4]`，导致第 5 页被第 1 页永久覆盖！同时发现单纯点击选层 `selectLayer` 会污染撤销栈、多指令批次 `dispatchCommandBatch` 未合并为单步撤销。 | 在 `src/store/studioStore.ts` 彻底加固多页历史状态机：<br>① `StudioTemporalSlice` 纳入 `{ document, selectedLayerId, suitePages, activePageIndex }`，`equality` 仅在真实文档/套图变更（`past.document === current.document && past.suitePages === current.suitePages`）时入栈，单纯点击选层不污染 `undo` 亦不清空 `redo`；<br>② `switchSuitePage` 纯切页导航期间自动 `pause()/resume()` Zundo；<br>③ `dispatchCommandBatch` 将 AI 单轮多条同步指令（如布光预设 + 柔光微调 + 曝光提亮）合并为 **1 个原子撤销步**，点击对话回执卡 `撤销` 一次即可完整回退整轮修改且绝不跨页串改。 | **PASS** |
| **4. 前后端自然语言意图与高分抠图中心缩放对齐** | 审计 UI 全部快捷气泡发往 `server/agentOrchestrator.ts` 的真实行为，发现 **3 处细微接缝偏差**：<br>① 当当前选中了文字层时，发送快捷气泡 *“把这页商品稍微放大一点”*，因 `findTargetLayerForInstruction` 正则未包含 `商品/产品/耳坠/翡翠/珍珠`，误回退到 `selectedLayerId`（文字层）；<br>② 放大/缩小商品时服务端固定按 `512px` 估算中心补偿，若用户上传了 `1024×1024` 实拍抠图，缩放后中心会向左上偏移；<br>③ 发送 *“第1张调亮一点换暖金光”* 时，`APPLY_RELIGHT_PRESET('editorial_warm')` 后紧跟的 `UPDATE_RELIGHT` 未携带 `presetName`，导致 `presetName` 被重置为 `'custom'`，悬浮栏「卡地亚暖金光」高亮丢失；此外 `清晨/自然柔光` 未加入 `hasSpatialOrLightingOrAiIntent` 前置正则。 | ① `src/services/apiClient.ts` 与 `studioStore.ts` 在 `AgentLayerSummary` 中透传 `naturalWidth` / `naturalHeight`；<br>② `server/agentOrchestrator.ts` 与前端离线兜底规划器同步基于真实 `naturalWidth × naturalHeight` 计算中心锚点等比缩放，并补齐 `商品|产品|耳坠|耳环|手链|手镯|胸针|翡翠|珍珠|宝石` 目标识别；<br>③ 同轮存在 `presetToApply` 时在 `relightPatch` 中保留 `presetName`，并将 `清晨|自然柔光|日系` 纳入布光意图路由；<br>④ `PixiStageEngine.ts` 补齐 `svg_overlay` 对 `imageDataUrl` 的兜底加载，与 `SuiteDocumentPreview` 保持 100% 一致。 | **PASS** |

---

## 二、本次审计修改的文件清单

| 文件路径 | 修改摘要 |
| :--- | :--- |
| `src/services/apiClient.ts` | 在 `AgentLayerSummary` 中新增可选字段 `naturalWidth?: number` 与 `naturalHeight?: number`，供对话 Agent 对任意分辨率抠图执行零漂移中心缩放 |
| `src/store/studioStore.ts` | 升级多页安全 Zundo 历史切片（纳入 `suitePages` 与 `activePageIndex`、过滤纯选层噪声、`switchSuitePage` 导航免入栈、`dispatchCommandBatch` 多指令单步原子撤销、收紧 `subscribe` 同页同步守卫）并在快照中导出图层 `naturalWidth/Height` |
| `src/components/CanvasWorkspace.tsx` | 重写 `handleStageDoubleClick`（Canvas 2D `measureText` 精确宽度 + 旋转逆变换逆序命中 + 自动激活 `select` 工具）并新增 `onPointerDownCapture` 画布点击自动 `blur()` 提交文字 |
| `src/components/suitePageRenderer.ts` | 为 `buildClientSuiteBackdropItems` 补齐单行标题水平居中坐标计算 `computeCenteredTextX` 与旋转主体中心补偿 `computeRotationCompensatedTopLeft` |
| `src/components/useStudioOrchestrator.ts` | 升级离线兜底对话规划器的主体缩放计算，读取真实 `naturalWidth / naturalHeight` 保持视觉中心零偏移 |
| `src/engine/gpu/PixiStageEngine.ts` | 增强 `svg_overlay` 图层纹理加载兼容（同时支持 `svgContent` 与 `imageDataUrl`） |
| `server/agentOrchestrator.ts` | 扩充「商品/耳坠/翡翠/珍珠」主体层寻址、基于真实 `naturalWidth/Height` 中心缩放、补齐「清晨自然柔光」布光触发，并修复同轮布光微调覆盖 `presetName` 的问题 |
| `README.md` | 更新双模工作台（默认 Canva 极简多页套图 + 常驻 AI 电商设计总监 / 可切 Pro PS 专业精修）架构总览、交互速查表及 `01`–`10` 全套研发简报索引 |

---

## 三、全量构建、算法与现网热重载接口联调结果

> **运行守护说明**：测试全程直接对接现网运行中的 `http://localhost:5173`（Vite 开发代理）与 `http://localhost:8787`（`tsx watch server/index.ts`），未终止或干扰任何现网开发守护进程。

### 1. 静态类型与生产构建检查

| 检查命令 | 退出码 | 验证结果 |
| :--- | :---: | :--- |
| `npm run typecheck` (`tsc --noEmit`) | **0** | `src/*` 与 `server/*` 全仓严格模式 **0 Error · 0 Warning** |
| `npm run build` (`vite build`) | **0** | 3098 个模块顺利编译打包（耗时 `6.16s`），稳定产出 `dist/index.html`、`dist/assets/index-DGoCs0xB.css`（`60.57 kB`）、独立 Web Worker `dist/assets/precision.worker-Cn6qoIw3.js`（`18.53 kB`）与 WebGL/Canvas 渲染包 |

### 2. 现网 `http://localhost:5173/api/*` 端到端联调与算法回归

| 验证模块 | 请求端点 / 测试场景 | 实测响应与断言指标 | 判定 |
| :--- | :--- | :--- | :---: |
| **网关健康与模型目录** | `GET :5173/api/health`、`GET :8787/api/health`、`GET :5173/api/kabuda/models`、`GET :5173/api/kabuda/balance` | HTTP 200，`service: "lumina-jewelry-studio-bff"`，`version: "0.4.2"`，完整返回 11 款认证 Kabuda 模型路由元数据 | **PASS** |
| **多品类 AI 商品解析** | `POST :5173/api/agent/analyze-product`（钻戒 `1024×1024` PNG 抠图 / 925 银南洋珍珠耳坠 / PT950 铂金翡翠吊坠） | HTTP 200，精准识别 `ring` (`gold_18k`)、`earring` (`silver_925`)、`necklace` (`platinum_950`)，自动返回 5 大套图角色、卖点清单与视觉总监中文简评 | **PASS** |
| **5 页套图生成与几何校验** | `POST :5173/api/kabuda/generate-suite`（小红书 `1080×1440` × `1024×1024` PNG 主体） | HTTP 200，返回完整 5 页（封面/微距/佩戴/礼盒/海报）；所有 SVG 底图 100% 无假戒重影与调试水印；`1024×1024` 主体自动探测缩放 `scaleX === scaleY` 零畸变、旋转中心处于黄金视觉区，全部 `suggestedTexts` 坐标无越界裁切 | **PASS** |
| **多轮对话跨页秒改与重出套图** | `POST :5173/api/agent/chat` | • *“把第 5 页的价格改成 ¥1,299”* → `targetPageIndex: 4` + `UPDATE_TEXT_LAYER` 精准命中第 5 页 `促销价签` + `briefPatch.suggestedPrice: "¥1,299"`；<br>• *“第1张调亮一点换暖金光”* → `targetPageIndex: 0` + 原子应用 `editorial_warm`（保留 `presetName`）与曝光微调；<br>• 选中文字层时发 *“把这页商品稍微放大一点”* → 精准定位 `jewelry_subject` 且 `1024×1024` 主体缩放前后中心偏差 `≤ 0.5px`；<br>• *“切换为清晨自然柔光”* → 触发 `APPLY_RELIGHT_PRESET("studio_softbox")`；<br>• *“上小红书 3:4，卡地亚暖金风，价格改 1680，直接出全套图”* → `triggerSuiteGeneration: true` + 完整 `briefPatch` | **PASS** |
| **多页 Zundo 原子撤销/重做** | 跨页编辑 Page 5 改价 → 切回 Page 1 执行 3 指令布光批次 → 连续 `undo()` × 2 → `redo()` | 纯切页与纯选层 `pastStates` 零增长；Page 1 的 3 条指令合并为 1 步原子撤销；首次 `undo()` 恢复 Page 1 布光且 **Page 5 的 `¥1,299` 与 `promo_poster` 100% 完好无损**；二次 `undo()` 自动跳回 Page 5 恢复 `¥1,999`；`redo()` 精准重放恢复 `¥1,299` | **PASS** |
| **精密色彩科学回归** | `srgbToLab` / `ciede2000` / `applyFrequencySeparationAndLabLock` | Sharma (2005) 标准测试对 #1 实测 `ΔE₀₀ = 2.0425`（误差 `< 1e-4`）；18K 金暖橙偏色样本经三区锁色后彩度色差由 `ΔE₀₀ = 12.66` 降至 **`1.57` (`green` ≤ 1.8)** | **PASS** |

---

## 四、一键启动与体验指南

```bash
cd /Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio

# 并行启动前端 Canva/Pro 双模工作台 (:5173) 与 Express 5 BFF (:8787)
npm run dev

# 全量静态类型检查与生产构建
npm run typecheck
npm run build
```

打开浏览器访问 **`http://localhost:5173`**：
1. 开箱默认进入 **✨ 极简模式 (Canva)**（已预载 5 页 2.5D 可重打光 18K 钻戒高奢套图）并展开右侧 **💬 AI 电商设计总监**；
2. 点击右侧 `💎 钻戒样图体验`（或左侧 `我的商品` 选择珍珠耳坠 / 翡翠吊坠 / 上传本地实拍图）→ 在企划确认卡点击 **`🚀 确认需求，生成整套 5 张电商图`** → 自动弹出 5 张故事板总览；
3. 点击任一卡片进入单张精修，**双击画布任意文字**原地打字改价，或在右侧对话框输入 *“把第 5 页的价格改成 ¥1,299”* 体验跨页零成本秒改；随时可点击顶栏 **`🎛️ 专业精修 (PS)`** 无损切入专业图层与三区蒙版精修模式。
