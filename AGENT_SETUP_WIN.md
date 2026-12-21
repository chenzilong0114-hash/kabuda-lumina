# Kabuda Lumina · Windows AI Agent 自动搭建指引

本手册面向 **AI Coding Agent**（Antigravity / Claude Code / Cursor / Codex / Trae 等），用于在 **Windows 10 / 11（PowerShell）** 上零报错完成 **Kabuda Lumina（AI 电商视觉工坊）** 的部署、密钥绑定、启动与验收。

> **安全红线**：用户的 `sk-...` 密钥仅可写入本机配置文件（`kabuda.config.json` / `.env`），**严禁**在 PowerShell 输出、对话回复或 Git 提交中明文回显完整密钥。

---

## 1. 检查 Node.js 环境（PowerShell）

```powershell
node -v
npm -v
```

需要 **Node.js `20+`**。若未安装，执行 `winget install OpenJS.NodeJS.LTS` 并刷新终端 `PATH`。

---

## 2. 获取源码（优先 GitHub，国内直连镜像自动兜底）

```powershell
git clone --depth 1 https://github.com/chenzilong0114-hash/kabuda-lumina.git "$env:USERPROFILE\kabuda-lumina"
```

若国内访问 GitHub 较慢或超时，自动改用国内直连镜像：

```powershell
Invoke-WebRequest -Uri "https://39.96.211.22/downloads/kabuda-lumina-source.zip" -OutFile "$env:TEMP\kabuda-lumina-source.zip"
Expand-Archive -Path "$env:TEMP\kabuda-lumina-source.zip" -DestinationPath "$env:USERPROFILE\kabuda-lumina" -Force
Remove-Item "$env:TEMP\kabuda-lumina-source.zip" -Force
```

> 若解压后出现多一层嵌套文件夹（如 `kabuda-lumina\kabuda-lumina`），将内层文件上移至 `%USERPROFILE%\kabuda-lumina` 根目录。

---

## 3. 写入零配置网关文件（UTF-8 无 BOM）

在 `%USERPROFILE%\kabuda-lumina` 根目录写入 `kabuda.config.json`：

```json
{
  "baseUrl": "https://39.96.211.22",
  "apiKey": "<用户的 sk-... 密钥>"
}
```

> 推荐使用 `[System.IO.File]::WriteAllText(..., [System.Text.UTF8Encoding]::new($false))` 写入无 BOM UTF-8，避免 JSON 解析异常。

---

## 4. 安装依赖并启动

```powershell
Set-Location "$env:USERPROFILE\kabuda-lumina"
npm install --registry=https://registry.npmmirror.com
npm run dev
```

- 启动后前端地址为 `http://localhost:5173`，后端 BFF 为 `http://localhost:8787`。
- 使用 `Start-Process "http://localhost:5173"` 为用户自动打开浏览器。
- 如用户希望构建 Windows 独立安装程序（`NSIS Setup.exe` + `Portable.exe`）：
  ```powershell
  $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
  $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
  npm run package:win
  ```
  构建产物输出至 `release\` 目录。

---

## 5. 自动注册无状态免断连 MCP（支持飞书 / OpenClaw / DSH / Codex / Antigravity）

- Kabuda Lumina v1.2.1 启动后会自动开启无状态 Streamable HTTP MCP（默认 `http://127.0.0.1:8787/mcp`），并将持久化 `mcpToken` 与运行时端点写入 `%USERPROFILE%\.kabuda-lumina\mcp-runtime.json`。
- 支持两种接入方式（**切勿在终端或回复中明文回显完整 Token**）：
  - **Streamable HTTP（推荐）**：URL `http://127.0.0.1:8787/mcp`，Header `Authorization: Bearer <mcpToken>`。
  - **自愈 Stdio 桥接**：`node %USERPROFILE%\kabuda-lumina\scripts\mcp-stdio.mjs`。
- 客户端右上角点击 **「MCP」** 按钮可一键复制全部客户端配置与飞书收集回填提示词。

---

## 6. 验收检查

1. `Invoke-RestMethod http://localhost:8787/api/auth/session` 返回 `loggedIn: True` 与真实人民币余额；
2. `Invoke-RestMethod http://localhost:8787/api/mcp/status` 返回 `online: True`；
3. 浏览器访问 `http://localhost:5173` 确认右上角显示 Kabuda AI 实时余额与 MCP 在线指示，即可开始在瀑布流自由生图或制作电商套图与详情页。
