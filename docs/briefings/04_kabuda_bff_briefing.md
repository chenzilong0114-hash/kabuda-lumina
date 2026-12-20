# 04 Kabuda AI Studio BFF 与指令编排简报

- **智能体**：`kabuda-bff-engineer`（Wave 2）
- **项目根目录**：`/Users/zilong/.gemini/antigravity/scratch/lumina-jewelry-studio`
- **归属边界**：严格仅创建/修改 `server/*` 与 `docs/briefings/04_kabuda_bff_briefing.md`，零改动 `src/*`。
- **验收结论**：
  - `server/*` 严格模式 `npx tsc --noEmit` 零报错通过（Exit 0）；
  - 启动 `npx tsx server/index.ts`（Mock/Demo 零配置模式）实测全部 **10 个 `/api/*` 路由**均返回 HTTP 200 及完全匹配 `src/services/apiClient.ts` 的 JSON 契约，400 参数校验与 404 路由均正常返回结构化错误，测试进程已干净关闭。

---

## 一、已交付模块清单

| 文件路径 | 核心职责 |
| :--- | :--- |
| `server/modelRouter.ts` | Kabuda AI Studio（`https://39.96.211.22/v1`）11 款认证模型目录、精准 RMB 定价表、参考图上限表、GPT Image 2.6 分辨率像素映射（`1K/2K/4K` × 多比例）、别名兼容归一化（含前端默认 `nano-banana-2` → `banana-3`）以及内容感知任务路由矩阵 |
| `server/kabudaClient.ts` | 生产级 Kabuda HTTPS 客户端：局部作用域 `https.Agent({ rejectUnauthorized: verifySsl })`（无全局 TLS 污染，兼容 `39.96.211.22` 自签证书）、SHA-256 LRU 缓存免费上传 `POST /v1/media/upload`、JSON `POST /v1/images/generations`、Node 原生 `FormData`+`Blob` 多部分表单 `POST /v1/images/edits`（专供 `gpt-image-2.6-*`）、服务端转 DataURL 避免浏览器 WebGL2/Canvas CORS 污染、`GET /api/usage/token/`（`total_available / 500000 = RMB`）余额查询，以及内置零密钥 Demo/Mock 回退引擎 |
| `server/agentOrchestrator.ts` | 自然语言画布 Agent 规划器：实盘接入 `claude-sonnet-5`（支持历史对话 + `AgentDocumentSnapshot` + 画布预览视觉输入），内置完整 `StudioCommand` 运行时校验消毒器与多意图中文珠宝设计师规则回退引擎，严格执行「优先 ¥0 本地 GPU/画布指令，按需触发云端 AI 生图」策略 |
| `server/index.ts` | Express 5 BFF 入口（默认端口 `process.env.PORT || 8787`），首行加载 `dotenv/config`，启用 `cors()`、`express.json({ limit: '50mb' })`，完整挂载 10 个路由、统一 400/404/5xx 异常处理及 `SIGINT`/`SIGTERM` 优雅退出 |

---

## 二、Kabuda 认证模型目录与任务路由矩阵

| 模型 ID | 类别 | 单价 (RMB) | 参考图上限 | 传输方式 | 路由适用场景 |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `banana-3` | `image_gen`（推荐） | ¥0.27 | 14 | JSON `/v1/images/generations` | 主图锁型场景、ROI 物理比例佩戴、8K 微距、法线/深度感知图 |
| `gpt-image-2.6-sunburst-特价` | `image_edit`（推荐） | ¥0.09 | 8 | Multipart `/v1/images/edits` | 高速 4K SKU/场景批量变体、Layer 0 去主体空景底图补全 |
| `gpt-image-2.6-flare-特价` | `image_gen` | ¥0.09 | 8 | Multipart `/v1/images/edits` | 低成本快速创意草图探索 |
| `tt-image-2.6` | `image_gen`（推荐） | ¥0.065 | 16 | JSON `/v1/images/generations` | 透明底 PNG 道具、珠宝主体抠离、中英文海报字效 |
| `doubao-seedream-5-5-261028` | `image_gen` | ¥0.33 | 14 | JSON `/v1/images/generations` | 翡翠/和田玉/古法金等东方高奢意境主图（关键词自动路由） |
| `muse-image` | `image_gen` | ¥0.10 | 10 | JSON `/v1/images/generations` | 超宽幅 4:1 / 8:1 / 1:8 / 21:9 电商详情横幅 |
| `banana-2.1` / `banana-pro` | `image_edit` | ¥0.22 / ¥0.23 | 14 / 10 | JSON `/v1/images/generations` | 品牌固定模特资产一致性连拍与精细人像棚拍 |
| `gem-4-hydrogen` | `vision_qa`（推荐） | ¥0.015 | 8 | `/v1/chat/completions` | 原图 vs 成图并排珠宝 QA 质检裁判（结构/色准/阴影打分） |
| `gem-3.8-flash` | `vision_qa` | ¥0.004 | 8 | `/v1/chat/completions` | 毫秒级初筛、主光源归一化方向估计与材质标签识别 |
| `claude-sonnet-5` | `agent_llm`（推荐） | ¥0.02 | 4 | `/v1/chat/completions` | 自然语言画布指令总线规划 & 可编辑高奢 SVG 促销贴片生成 |

---

## 三、全量 10 个 BFF 路由与契约验证记录

| 方法 | 路由路径 | 实盘模型默认路由 | Mock 模式回退特性 | 实测结果 |
| :---: | :--- | :--- | :--- | :---: |
| `GET` | `/api/health` | — | 返回 `kabudaConfigured: false`、`verifySsl: false`、`uptimeSec` | HTTP 200 |
| `GET` | `/api/kabuda/balance` | `GET /api/usage/token/` | 返回演示余额 `¥128.50`（实盘按 `total_available / 500000` 换算 RMB） | HTTP 200 |
| `GET` | `/api/kabuda/models` | `GET /v1/models` | 返回 11 款完整认证目录及 `rawModelIds` | HTTP 200 |
| `POST` | `/api/kabuda/generate` | `banana-3`（支持别名/内容自动路由） | 生成带参考图合成与细微暖偏移的影棚 SVG DataURL，便于直接演示 Tri-Zone 锁色与卷帘对比 | HTTP 200 |
| `POST` | `/api/kabuda/roi-wear` | `banana-3` | 精确计算 `effectiveScalePxPerMm = bodyRefPx / bodyRefMm` 并合成带接触阴影的 ROI 佩戴图及局部裁切图 | HTTP 200 |
| `POST` | `/api/kabuda/decompose-bg` | `gpt-image-2.6-sunburst-特价` + `tt-image-2.6` | 输出 `subjectImageUrl`、`backgroundImageUrl`（含可选投影保留）、`alphaMaskUrl` | HTTP 200 |
| `POST` | `/api/kabuda/perception` | `banana-3` + `gem-3.8-flash` | 输出 `#8080ff` 切线空间法线贴图、灰度深度图、`dominantLightDir` 与中文 `materialTags` | HTTP 200 |
| `POST` | `/api/kabuda/svg-promo` | `claude-sonnet-5` | 内置 4 套高奢透明底 SVG 排版模板（`luxury_minimal` / `champagne_gold` / `editorial_serif` / `campaign_ribbon`） | HTTP 200 |
| `POST` | `/api/qa/judge` | `gem-4-hydrogen` | 结合传入 `ColorGuardMetrics`（ΔE₀₀ 与 PSNR）生成结构/色准/阴影三维分与 `ready` 判定 | HTTP 200 |
| `POST` | `/api/agent/plan` | `claude-sonnet-5` | 实测复杂中文指令「把戒指往右移一点，切换蒂芙尼冷调黑白卡，加个『18K 臻品』标题，顺便把暖偏色锁一下」精准输出 6 条 **¥0 本地指令**：`MOVE_LAYER (304, 256)` → `APPLY_RELIGHT_PRESET (black_card_metal)` → `UPDATE_RELIGHT (temperature:-0.28, hueLock:true)` → `ADD_TEXT_LAYER (18K 臻品)` → `UPDATE_TRIZONE` → `TRIGGER_LAB_COLOR_LOCK` | HTTP 200 |

---

## 四、给 Wave 3 联调（Agent 6）与运维配置说明

1. **零配置即开即用**：直接运行 `npm run dev` 或 `npm run dev:server`，即使 `.env` 未填写 `KABUDA_API_KEY`，所有 10 个路由均自动运行在 `mode: "mock"`，前端画布、Tri-Zone Worker 与 Agent 对话可完整端到端演示。
2. **切换实盘 Kabuda 网关**：复制 `.env.example` 为 `.env`，填入 `KABUDA_API_KEY=sk-...` 并保持 `KABUDA_VERIFY_SSL=false`（面向 `https://39.96.211.22` 自签 IP 证书），重启 BFF 即自动进入 `LIVE (Kabuda Gateway)` 模式。
3. **防 Canvas CORS 污染保障**：实盘生成的远程图片 URL 会由 BFF 服务端使用内置 `https.Agent` 拉取并转为 `data:image/...;base64,...` 返回前端，确保浏览器端 PixiJS v8 WebGL2 与 Worker `applyTriZoneLockFromUrls` 零跨域/自签证书报错。
4. **别名兼容保护**：由于前端 `studioStore.ts` 默认 `selectedImageModel` 为 `'nano-banana-2'`，`server/modelRouter.ts` 已自动将其映射至 Kabuda 认证旗舰模型 `'banana-3'`，避免用户首次直接点击生成时发生模型 ID 不匹配。
