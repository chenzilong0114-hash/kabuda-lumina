# Kabuda Lumina · macOS AI Agent 自动搭建指引

本手册面向 **AI Coding Agent**（Antigravity / Claude Code / Cursor / Codex / Trae 等），用于在 **macOS（Apple Silicon M1–M4 或 Intel x64）** 上零报错完成 **Kabuda Lumina（AI 电商视觉工坊）** 的部署、密钥绑定、启动与验收。

> **安全红线**：用户的 `sk-...` 密钥仅可写入本机配置文件（`kabuda.config.json` / `.env`），**严禁**在终端输出、对话回复或 Git 提交中明文回显完整密钥。

---

## 1. 检查 Node.js 环境

```bash
node -v && npm -v
```

需要 **Node.js `20+`**。若未安装，可通过 Homebrew（`brew install node`）或官方安装包完成安装。

---

## 2. 获取源码（优先 GitHub，国内直连镜像自动兜底）

```bash
git clone --depth 1 https://github.com/chenzilong0114-hash/kabuda-lumina.git ~/kabuda-lumina
```

若国内拉取 GitHub 较慢或超时，改用国内直连源码镜像：

```bash
curl -fSL "https://39.96.211.22/downloads/kabuda-lumina-source.tar.gz" -o /tmp/kabuda-lumina-source.tar.gz \
  && mkdir -p ~/kabuda-lumina \
  && tar -xzf /tmp/kabuda-lumina-source.tar.gz -C ~/kabuda-lumina --strip-components=1 \
  && rm -f /tmp/kabuda-lumina-source.tar.gz
```

---

## 3. 写入零配置网关文件（自动绑定专属密钥）

进入 `~/kabuda-lumina`，写入 `kabuda.config.json`：

```json
{
  "baseUrl": "https://39.96.211.22",
  "apiKey": "<用户的 sk-... 密钥>"
}
```

建议设置仅本机用户可读权限：`chmod 600 kabuda.config.json`

---

## 4. 安装依赖并启动

```bash
cd ~/kabuda-lumina
npm install --registry=https://registry.npmmirror.com
npm run dev
```

- 启动完成后，前端访问地址为 `http://localhost:5173`，后端 BFF 为 `http://localhost:8787`。
- 使用 `open http://localhost:5173` 自动为用户打开工作台。
- 如用户希望打包为独立的 macOS 桌面应用（`.dmg` / `.app`），运行：
  ```bash
  ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/" \
  ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/" \
  npm run package:mac
  ```
  构建产物输出至 `release/` 目录。

---

## 5. 自动注册无状态免断连 MCP（支持飞书 / OpenClaw / DSH / Codex / Antigravity）

- Kabuda Lumina v1.2.1 启动后会自动开启无状态 Streamable HTTP MCP（默认 `http://127.0.0.1:8787/mcp`），并将持久化 `mcpToken` 与实时地址写入 `~/.kabuda-lumina/mcp-runtime.json`（及 `kabuda.config.json`）。
- 支持两种接入方式（**切勿在回复或日志中明文回显完整 Token**）：
  - **Streamable HTTP（推荐）**：URL `http://127.0.0.1:8787/mcp`，Header `Authorization: Bearer <mcpToken>`。
  - **自愈 Stdio 桥接**：`node ~/kabuda-lumina/scripts/mcp-stdio.mjs`（客户端未启动也不报错，打开客户端即自动接通）。
- 也可在客户端右上角点击 **「MCP」** 按钮，一键复制飞书/OpenClaw/DSH、Codex、Antigravity、Claude Code / Cursor 配置与实时调用日志。

---

## 6. 验收检查

1. `curl -s http://localhost:8787/api/auth/session` 返回 `"loggedIn": true` 且显示真实人民币余额；
2. `curl -s http://localhost:8787/api/mcp/status` 返回 `"online": true` 与 `"mcpUrl": "http://127.0.0.1:8787/mcp"`；
3. 打开 `http://localhost:5173`，确认右上角显示统一 Kabuda AI 品牌标、实时人民币余额与绿色 MCP 在线指示，即可在「灵感瀑布流」自由生图或在「电商主图 / 详情页」制作全套商业视觉。
