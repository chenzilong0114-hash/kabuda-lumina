# Kabuda Lumina · AI 电商视觉工坊

**Kabuda Lumina** 是专为 **Kabuda AI（New API）多模态算力网关** 打造的开源全行业 AI 电商主图与详情页创作工坊（**macOS & Windows 双端原生桌面应用 + Web 工作台 · MIT 开源 · 零广告 · 本地隐私持久化**）。

与姊妹产品 [Kabuda Canvas（卡布达画布）](https://github.com/chenzilong0114-hash/kabuda-canvas) 构成双旗舰矩阵：Canvas 专注视频与漫剧无限画布，**Lumina 专注高转化电商视觉全流程**——拖入手机商品原图，一站直出 **5 张 2K 商业主图套图 + 6 屏淘宝/天猫/抖音满幅品牌详情页**，并支持原地精准修改、拆出调大小、圈选局部重绘与实时品牌 DNA 拆解。

---

## 核心能力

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
