# Kabuda AI · Lumina 视觉工坊 (v1.3.0)

**Kabuda Lumina** 是专为 **Kabuda AI（New API）多模态算力网关** 打造的开源 **AI 电商视觉智能体与创作工坊**（**macOS & Windows 双端原生桌面应用 + Web 工作台 + 3D 导演台 + 本地长期记忆 + 无状态自愈 MCP · MIT 开源 · 零广告**）。

与姊妹产品 [Kabuda Canvas（卡布达画布）](https://github.com/chenzilong0114-hash/kabuda-canvas) 保持 **100% 统一 Kabuda AI 品牌视觉与基因**：Canvas 专注视频与漫剧无限画布，**Lumina 专注「3D 棚拍导演台（打光/换机位/专业相机控制）+ 全自动电商视觉闭环 + 本机店铺长期记忆 + Flow 瀑布流单图创作 + 5 张电商主图套图 & 6 屏详情页 + 飞书/OpenClaw/DSH/Codex 免断连 MCP」**。

---

## 核心能力

- **资深 4A 电商美工灵魂档案 `SOUL.md`（`~/.kabuda-lumina/SOUL.md` · v1.3.0 全新上线）**：
  - 类似 OpenClaw `SOUL.md` 机制，本机持久化一份可随时编辑的「首席电商视觉总监 & 资深 4A 美工」审美宪法，**同时接管右侧 AI 对话、主图套图拍摄提示词与详情页原创排版引擎**，改完免重启立即全局生效，也支持在软件内一键编辑或通过 MCP 同步读写。
- **AI 原创策展详情页工坊（告别固定模板 + 先核实真实参数 · 0 杜撰）**：
  - **拒绝千品一面套模板**：AI 视觉总监直接看商品与主图实拍画面，结合品类特征、品牌 DNA 与 `SOUL.md` 自主构思 5–7 屏叙事动线与差异化版式，并发自写每屏专属 HTML/CSS（内置数学级 WCAG 对比度防线，绝不黑底黑字或浅底白字）。
  - **零杜撰反向参数核对**：生成详情页前自动弹出全留空真实参数核对单（材质/尺寸/克重/售价），填了的精准写入，**留空项严禁 AI 编造假数字或假材质**，自动切换为纯视觉美学表达。
  - **所见即所改 + 高清交付**：主图末尾专属「生成详情页」一键衔接；支持双击任意文字 0 延迟原地直改、单击/框选交给右侧 Agent 手术式精修，一键导出 **1500px Retina 无缝长图 PNG** 或逐屏切片 PNG。
- **3D 导演台（棚拍打光 + 3D 自由换机位 + 真实相机设备控制 · v1.3.0 全新上线）**：
  - 内置交互式 Three.js 3D 虚拟摄影棚，支持 **棚拍打光 / 3D 换机位 / 机位 + 打光联动** 三种创作模式，可直接在 3D 空间拖拽主光/轮廓光灯球与电影机机位，并切换 **空间总览 / 相机取景** 双视角。
  - 内置 10 套商业/电影打光预设与 10 套经典机位预设，并配备 **6 款旗舰机身**（哈苏 X2D 100C、飞思 IQ4 150MP、徕卡 SL3、索尼 A7R V、ARRI Alexa 35、富士 GFX100 II）、**5 档焦段**、**5 档光圈**与 **5 种色彩科学**。
- **品牌 DNA 2.0 + 12 种电商镜头 + 9 国出海多语言 + 独立「项目与资产」中心**：
  - 支持直接编辑任意品牌 DNA（绑定官方 Logo 与 4 种落位、固定专属模特图、真实礼盒包装图、禁用词与自定义参数），12 种电商主图角色自由组合 + 反像素照搬重布景，支持中/繁/英/日/韩/西/德/法/泰 **9 国母语零穿帮**输出。
  - 全新极简 3 标签顶栏（灵感瀑布流 · 电商工坊 · 项目与资产），独立全屏项目与资产中心支持多图批量管理、筛选、导入导出与大图灯箱。
- **内置应用内远程热更新（OTA）+ 18 工具无状态自愈 MCP**：
  - 支持一键在线热更新与自动静默拉取最新修复（无需每次重新下载 120MB 完整安装包）；
  - 启动即开放 Streamable HTTP 端点 `http://127.0.0.1:8787/mcp`（持久化 Bearer Token，零 404 断连）与零依赖 Stdio 桥接 `scripts/mcp-stdio.mjs`，开放 **18 个 MCP 工具**（含 `get_agent_soul` / `update_agent_soul`、`director_3d_shoot`、`run_autonomous_mission`、`generate_image` / `generate_ecommerce_suite` / `generate_detail_page` 等），供飞书 / OpenClaw / DSH / Codex 直接调用。

- **全行业商品智能识别 & 锁定真实上身比例**：美妆护肤、数码潮电、箱包服饰、茶饮礼盒、家居摆件、珠宝饰品通用；支持 1–6 张多角度手机实拍（macOS 原生兼容 `.HEIC`），自动识别上身参考图并锁死真实物理比例，告别 AI 夸张失真。
- **自选张数纯净无字主图套图 + 强锁定默认品牌 DNA**：支持 1~5 张自由勾选（生成前取消不需要的张数、生成后单删或单补拍某张、或直接口头说“不要礼盒氛围”）；默认 100% 纯净无字实拍（告别主图文字遮挡与杂乱配色，海报加字可按需开启）；内置开箱即用并持久化在本机的**默认品牌 DNA**（且严格锁定执行，Agent 绝不擅自另起新模板），配合自动产品一致性核验。
- **Canva 级精准修改（小白也能零门槛精修）**：
  - **拆出调大小**：基于原生色键在位提取，自由拖动缩放商品大小后无损重融光影；
  - **圈出局部重画（深度融合无接缝 · 支持贴参考图 / Logo）**：纯实心选区 + 距离变换羽化与外环白平衡微对齐，可附加 1–3 张 Logo 或元素参考图实现无虚线深度融合；
  - **网络抗抖动加固**：针对 VPN / TUN 虚拟网卡环境禁用易断 TLS 会话缓存，握手失败自动换新连接与 TLS 1.2 重试（严格仅在握手前重试、零重复扣费）。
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
