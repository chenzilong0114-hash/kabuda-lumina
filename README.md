# Kabuda AI · Lumina 视觉工坊 (v1.2.0)

**Kabuda Lumina** 是专为 **Kabuda AI（New API）多模态算力网关** 打造的开源 **AI 电商视觉 Agent Harness 与创作工坊**（**macOS & Windows 双端原生桌面应用 + Web 工作台 + 本地长期记忆 + 无状态自愈 MCP · MIT 开源 · 零广告**）。

与姊妹产品 [Kabuda Canvas（卡布达画布）](https://github.com/chenzilong0114-hash/kabuda-canvas) 保持 **100% 统一 Kabuda AI 品牌视觉与基因**：Canvas 专注视频与漫剧无限画布，**Lumina 专注「闭环自检 Visual Agent Harness + 本机电商长期记忆 + Flow 瀑布流单图创作 + 5 张电商主图套图 & 6 屏详情页 + 飞书/OpenClaw/DSH/Codex 免断连 MCP」**。

---

## 核心能力

- **自主闭环 Visual Agent Harness（不半路停下 · 自动验收修复）**：发一句完整电商需求，服务端自主拆解多步任务树（品牌 DNA 拆解 → 跨行业识品 → 批量生图/套图 → VLM 视觉打分验收 → **低于及格线自动诊断缺陷并重绘修复** → 6 屏详情页与切片交付），内置人民币预算护栏与 Human-in-the-Loop 断点续跑。
- **本机持久化电商长期记忆库（`~/.kabuda-lumina/memory/studio-memory.json`）**：记住你的店铺长期档案、审美偏好、严格红线（如“饰品上身宁小勿大、禁止廉价红贴纸”）、历史 SKU 交付经验，并在每次质检修复后**自动沉淀防踩坑规则**；越用越懂你的店铺，数据 100% 留在本机。
- **Flow 灵感瀑布流单图 / 批量工坊（对标 Google Flow 布局 · 瓷白电光蓝统一美学）**：不局限于电商！支持自由单图/1~4 张批量出图、自然画幅瀑布流展示、底部悬浮磨砂指令胶囊、1~6 张参考图连续迭代、原生透明底免抠 PNG，且单图可一键送去精修或转为 5 张电商套图。
- **内置无状态自愈 MCP 服务（15 个工具 · 飞书 + OpenClaw / DSH / Codex / Antigravity 载体）**：
  - 启动即开放 Streamable HTTP 端点 `http://127.0.0.1:8787/mcp`（持久化 Bearer Token，零 404 断连）与零依赖自愈 Stdio 桥接 `scripts/mcp-stdio.mjs`。
  - 开放 **15 个 MCP 工具**（含 `run_autonomous_mission` 一句话全自动闭环、`get_mission_status` 断点续跑、`get_studio_memory` / `save_studio_memory` 读写本机店铺记忆、`generate_image` / `generate_ecommerce_suite` / `generate_detail_page` / `list_assets` / `get_asset` 等）。
  - 外部智能体在飞书下达生图或全链路任务后，图片实时落盘 `~/.kabuda-lumina/workspace-assets/`、实时 SSE 推送至桌面端瀑布流，并返回 `localFilePath` 与 `publicImageUrl` 供飞书消息卡片 / 多维表格自动收集回填。

- **全行业商品智能识别 & 锁定真实上身比例**：美妆护肤、数码潮电、箱包服饰、茶饮礼盒、家居摆件、珠宝饰品通用；支持 1–6 张多角度手机实拍（macOS 原生兼容 `.HEIC`），自动识别上身参考图并锁死真实物理比例，告别 AI 夸张失真。
- **5 张 2K 商业主图套图 + 自动产品一致性核验**：并发生成封面主图、120mm 工艺微距、实拍比例上身/场景图、礼盒氛围图与卖点海报；内置商业影棚光学预设（自然侧逆光 / 高奢柔光箱 / 午后窗影 / 清冷极简）与自动一致性对比复查。
- **Canva 级精准修改（小白也能零门槛精修）**：
  - **拆出调大小**：基于原生色键在位提取，自由拖动缩放商品大小后无损重融光影；
  - **圈出局部重画（支持贴参考图 / Logo）**：画布内悬浮提示框，可附加 1–3 张 Logo 或元素参考图精准局部融合；
  - **无损矢量文字排版**：双击即改，导出含字版 / 纯净无字版 / PSD。
- **6 屏满幅品牌详情页工坊（对标淘宝 / 天猫 / 抖音旗舰店）**：
  - **Agent 反向信息采集**：按行业自动追问真实尺寸、链长、克重、容量与卖点，并支持补传尺寸图/证书图/礼盒实拍；
  - **所见即所改**：支持上下顺滑滚动、**双击任意文字 0 延迟原地直改**、**单击任意元素 / 拖拽框选区域**交给右侧 Agent 手术式精修；
  - **高清交付**：一键导出 **1500px Retina 无缝长图 PNG** 或 **6 屏独立切片 PNG**。
- **内置跨平台浏览器 & 品牌 DNA 引擎**：直接贴入淘宝/品牌链接或打开内置浏览器浏览目标店铺，一键视觉拆解品牌色板、灯光与调性并全局继承到主图与详情页。
- **完整 Kabuda AI 账号体系 + 本地项目与图片资产库**：内置账号密码登录（自动签发专属 `sk-...`）、注册、密钥直连、卡密兑换与实时人民币余额同步；所有项目草稿、生成成片与本地导入素材全部持久化在本地 IndexedDB，支持搜索、重命名、复制、JSON 备份导入导出、批量下载与大图灯箱预览。

---

## 方式一：直接下载 Mac / Windows 桌面客户端（推荐，免装环境）

前往 [GitHub Releases](https://github.com/chenzilong0114-hash/kabuda-lumina/releases) 或 [Kabuda AI 控制台](https://39.96.211.22) 下载对应安装包：

- **macOS（Apple Silicon M1–M4）**：`Kabuda-Lumina-*-mac-arm64.dmg`
- **macOS（Intel 芯片）**：`Kabuda-Lumina-*-mac-x64.dmg`
- **Windows（64 位安装版 / 绿色免装版）**：`Kabuda-Lumina-*-win-x64-setup.exe` / `Kabuda-Lumina-*-win-x64-portable.exe` / `Kabuda-Lumina-*-win-x64.zip`

安装打开后，点击右上角 **「登录 Kabuda AI」**（支持账号密码登录、注册或粘贴 `sk-...` 密钥直连）即可立即使用。

---

## 方式二：AI Agent 一键自动搭建

登录 [Kabuda AI 算力控制台](https://39.96.211.22)，复制 **Kabuda Lumina** 的 Mac / Windows 搭建口令发给任意 AI Coding Agent（Antigravity / Claude Code / Cursor / Codex / Trae）即可全自动完成拉取、密钥绑定与启动。

详细 Agent 自动部署手册：
- macOS 部署指引：[AGENT_SETUP_MAC.md](./AGENT_SETUP_MAC.md)
- Windows 部署指引：[AGENT_SETUP_WIN.md](./AGENT_SETUP_WIN.md)

---

## 方式三：开发者源码运行与双端打包

### 环境要求
- **Node.js `20+`**（推荐 `22+`）与 `npm`
- 本机已安装 **Chrome** 或 **Microsoft Edge**（用于详情页 2x 高清 PNG 导出与内置浏览器）

### 1. 获取源码并安装依赖

```bash
git clone --depth 1 https://github.com/chenzilong0114-hash/kabuda-lumina.git
cd kabuda-lumina
npm install
```

### 2. 配置网关（可选，也可启动后在界面内直接登录）

复制 `kabuda.config.example.json` 为 `kabuda.config.json`（已被 `.gitignore` 忽略，切勿提交到 Git）：

```json
{
  "baseUrl": "https://39.96.211.22",
  "apiKey": "sk-你的专属密钥"
}
```

### 3. 启动工作台

```bash
# 开发模式（前端 Vite 5173 + 后端 BFF 8787 热更新）
npm run dev

# 生产单进程模式（自动构建前端与后端，默认 http://127.0.0.1:8787）
npm start

# 启动桌面端窗口预览
npm run dev:desktop
```

### 4. 打包独立桌面安装包

```bash
# macOS Apple Silicon (.dmg + .zip)
npm run package:mac

# macOS Intel x64 (.dmg + .zip)
npm run package:mac:x64

# Windows x64 (NSIS Setup.exe + Portable.exe)
npm run package:win
```

> 推送 `v*` 标签（如 `git tag v1.0.0 && git push origin v1.0.0`）时，GitHub Actions（[`.github/workflows/build-desktop.yml`](./.github/workflows/build-desktop.yml)）会自动云端并行构建 macOS (`arm64` / `x64`) 与 Windows (`x64`) 全部安装包并发布到 GitHub Releases。

---

## 相关链接

- **GitHub 仓库**：<https://github.com/chenzilong0114-hash/kabuda-lumina>
- **Kabuda AI 算力控制台 & 密钥管理**：<https://39.96.211.22>
- **New API 门户上架接入说明**：[docs/NEW_API_PORTAL_INTEGRATION.md](./docs/NEW_API_PORTAL_INTEGRATION.md)
- **开源协议**：MIT License（详见 [LICENSE](./LICENSE)）
