# Kabuda Lumina · New API (`https://39.96.211.22`) 门户上架接入指南

本文件提供将 **Kabuda Lumina（AI 电商视觉工坊）** 同步上架到 `new-api-portal`（`https://39.96.211.22`）所需的全部标准产物路径与一键接入代码片段，与现有 **Kabuda Canvas** 保持 100% 一致的视觉与体验规范。

## 1. 推荐托管路径（国内高速镜像 + GitHub Releases）

| 产物 | GitHub Releases（国际/CI 自动发布） | ECS 国内直连镜像（`/downloads/`） |
| :--- | :--- | :--- |
| **macOS Apple Silicon 安装包** | `Kabuda-Lumina-1.0.0-mac-arm64.dmg` | `https://39.96.211.22/downloads/Kabuda-Lumina-1.0.0-mac-arm64.dmg` |
| **macOS Intel 安装包** | `Kabuda-Lumina-1.0.0-mac-x64.dmg` | `https://39.96.211.22/downloads/Kabuda-Lumina-1.0.0-mac-x64.dmg` |
| **Windows 64 位安装版** | `Kabuda-Lumina-1.0.0-win-x64-setup.exe` | `https://39.96.211.22/downloads/Kabuda-Lumina-1.0.0-win-x64-setup.exe` |
| **Windows 绿色免装版** | `Kabuda-Lumina-1.0.0-win-x64-portable.exe` / `.zip` | `https://39.96.211.22/downloads/Kabuda-Lumina-1.0.0-win-x64.zip` |
| **macOS 源码包（Agent 兜底）** | `https://github.com/chenzilong0114-hash/kabuda-lumina.git` | `https://39.96.211.22/downloads/kabuda-lumina-source.tar.gz` |
| **Windows 源码包（Agent 兜底）** | `https://github.com/chenzilong0114-hash/kabuda-lumina.git` | `https://39.96.211.22/downloads/kabuda-lumina-source.zip` |

## 2. 零配置客户端协议（已完全兼容 New API）

- **账号密码登录**：直连 `POST /api/user/login` + 自动查找或签发默认令牌 `POST /api/token/`，用户无需手动去网页复制 Key。
- **密钥直连**：直连 `GET /api/usage/token/` 验密并换算人民币余额（`quota / 500000`）。
- **卡密兑换充值**：直连 `POST /api/user/topup`，支持在客户端内直接核销卡密充值。
- **本机自动绑定**：AI Agent 一键口令写入 `kabuda.config.json`（`{ "baseUrl": "https://39.96.211.22", "apiKey": "sk-..." }`），启动即自动登录。

## 3. 一键推送至 GitHub 并触发 Mac + Windows 云端自动打包

```bash
# 1. 创建公开开源仓库并推送代码（在项目根目录执行）
gh repo create chenzilong0114-hash/kabuda-lumina --public --source=. --remote=origin --push

# 2. 打 v1.0.0 标签，自动触发 GitHub Actions 编译 macOS (arm64/x64) + Windows (x64) 安装包并发布 Release
git tag v1.0.0
git push origin v1.0.0
```
