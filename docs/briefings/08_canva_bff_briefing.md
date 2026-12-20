# 08 Canva 多页套图生成、商品解析与多轮对话总监 BFF 研发简报（Wave 4.2）

- **智能体**：Agent 08（`kabuda-bff-engineer` / `canva-bff-agent-engineer`）
- **项目根目录**：`/Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio`
- **归属与修改范围**：仅修改 `server/*` 与本简报 `docs/briefings/08_canva_bff_briefing.md`，严格遵守冻结契约，**零触碰 `src/*`**。
- **验证结论**：
  - `server/*` 全量严格类型检查（`npx tsc --noEmit --strict`）**Exit 0 · 0 Errors**。
  - 在临时端口 `:8799`（零干扰现网 `:8787` 开发服务，测试完毕后已干净销毁进程并释放端口）完成全链路自动化断言：
    1. `POST /api/kabuda/generate` 与 `POST /api/kabuda/generate-suite` 全部 Mock 影棚背景 **100% 剔除假戒指重影与底部调试水印文本**；
    2. `POST /api/agent/analyze-product` 支持实盘 `gem-4-hydrogen` / `gem-3.8-flash` 视觉解析及离线多品类智能解析（钻戒、925 银珍珠耳钉、18K 翡翠项链等）；
    3. `POST /api/kabuda/generate-suite` 支持 4 大高奢视觉风格 × 4 大电商平台尺寸 × 5 大套图角色的底图渲染、原始像素尺寸感知 `subjectPlacement`、推荐 2.5D 布光预设与高对比可编辑文案排版；
    4. `POST /api/agent/chat` 支持多轮企划变更并触发全套图生成（`triggerSuiteGeneration: true` + `briefPatch`）、跨页定位秒改价格/标题（¥0 `UPDATE_TEXT_LAYER`）、切页跳转（`targetPageIndex`）及光影/缩放/位移/CIE Lab 三区锁色指令编排。

---

## 一、本次变更与新增模块清单

| 文件路径 | 核心职责与升级内容 |
| :--- | :--- |
| `server/suiteDirector.ts` *(新增)* | 1. **100% 无戒纯净商业影棚 SVG 背景合成器**（`buildRingFreeMockBackdropDataUrl`）：按 `VisualStyleId`（`obsidian_luxury`、`cartier_warm`、`natural_morning`、`oriental_jade`）、`EcommercePlatform`（含 `amazon_white` 纯白无影墙）与 `SuiteRole`（主图展台接触阴影、微距焦散散景、戒指/耳饰/项链专属解剖级柔光模特佩戴底图、高定丝绒礼盒缎带、电商卖点留白卡片海报）生成杂志级纯净背景；<br>2. **原图尺寸感知坐标解算器**（`probeImageDimensionsFromDataUrl` + `computeTopLeftSubjectPlacement`）：自动探测 PNG / JPEG / WebP / SVG 抠图的真实宽高，按左上角 `(0, 0)` 锚点与旋转中心补偿计算精准 `LayerTransform`；<br>3. **多模态商品解析融合器**（`buildContextAwareMockProductAnalysis` + `mergeLiveVlmProductAnalysis`）与 **5 页套图蓝图编排器**（`buildSuiteRoleBlueprint`）。 |
| `server/kabudaClient.ts` | 1. 重构 `buildMockSceneDataUrl` 与 `buildMockRoiWearDataUrl`，彻底根除早期 Mock 模式中心绘制假钻戒/圆环导致的「双戒重影（Double-Ring Ghosting）」及底部 `MOCK #1` 调试水印；<br>2. 新增 `analyzeProduct`（实盘上传图片至免费 SHA-256 缓存 `/v1/media/upload` 并调用 `gem-4-hydrogen` 输出结构化 `ProductAnalysisBrief`，异常或无 Key 时平滑降级至上下文感知规则解析）；<br>3. 新增 `generateSuite`（实盘按角色并发调度 `banana-3` 渲染 `hero_cover` / `macro_detail` / `model_wearing`，调度 `gpt-image-2.6-sunburst-特价` 渲染 `gift_scene` / `promo_poster`，单页异常自动回退纯净奢品 SVG 底图）。 |
| `server/agentOrchestrator.ts` | 1. 在 `validateAndNormalizeCommands` 与系统提示词中补齐 Wave 4 新增的两条 ¥0 同步画布指令：`UPDATE_TEXT_LAYER` 与 `RESIZE_DOCUMENT`；<br>2. 新增多轮对话编排引擎 `handleStudioAgentChat`（实盘 `claude-sonnet-5` + 离线全功能中文视觉总监规则引擎），支持跨页语义寻址、企划简报补丁、一键出套图触发与中心等比缩放位移。 |
| `server/modelRouter.ts` | 扩展 `RoutingTaskKind`（新增 `product_analyze` → `gem-4-hydrogen`、`suite_backdrop` → `banana-3`、`agent_chat` → `claude-sonnet-5`），完整保留原有 14 类路由映射。 |
| `server/index.ts` | 在保留原有 10 个接口 100% 兼容的基础上，挂载 `POST /api/agent/analyze-product`、`POST /api/kabuda/generate-suite`、`POST /api/agent/chat` 三大新路由（支持 `hintText` / `fileName` / `userHint` 自动合并与安全快照兜底）。 |

---

## 二、关键技术细节与架构契约对齐

1. **彻底消除双戒重影与亮暗背景对比度自适应**
   - 无论在 Mock 演示模式还是 Live 实盘生成提示词中，底图均强制声明 **Empty Clean-Plate Stage（严禁在底图绘制任何珠宝、戒指或杂乱文字）**，使前景 `jewelry_subject` 透明抠图层叠加在展台接触阴影、模特无名指/耳垂/锁骨或丝绒礼盒卡槽之上时自然贴合、零重影。
   - 针对浅色风格（`natural_morning` 清晨洞石亚麻与 `amazon_white` 亚马逊纯白底），`suggestedTexts` 自动切换为高对比深炭墨色（`#241f1b` / `#191b22`）与古铜金强调色；针对暗调奢品风格（`obsidian_luxury`、`cartier_warm`、`oriental_jade`）则采用暖香槟金与象牙白排版，并根据字符像素宽度自动字号防溢出。
2. **多轮对话总监的 ¥0 优先与跨页精准定位策略**
   - **全套图企划触发**：如 *「上小红书 3:4，卡地亚暖金风，价格改 1680，直接出全套图」* → 自动提取 `briefPatch: { platform: 'xiaohongshu_3_4', styleId: 'cartier_warm', suggestedPrice: '¥1,680' }` 并返回 `triggerSuiteGeneration: true`。
   - **跨页零成本改价改字**：如 *「把第 5 页的价格改成 ¥1,299」* 或在封面页直接说 *「把价格改成 ¥1,299」* → 自动检索 `allPageSnapshots` 定位含价签图层的页面（`targetPageIndex: 4`），生成 `UPDATE_TEXT_LAYER` 就地改字，耗时 <10ms、API 成本 ¥0。
   - **实时光影、中心等比缩放与三区锁色**：支持 *「亮一点 / 换暖金光 / 换蒂芙尼冷光 / 把戒指放大一点 / 往右移 / 锁一下偏色 / 重新生成这张背景」*，缩放时自动补偿左上角锚点偏移以保持珠宝视觉中心不漂移。
