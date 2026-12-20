#!/usr/bin/env node
/**
 * Kabuda Lumina — Zero-Dependency Self-Healing MCP Stdio Bridge
 *
 * Allows Stdio-first MCP clients (Codex, OpenClaw, DSH, Claude Code, Cursor, Feishu Agents)
 * to connect to Kabuda Lumina seamlessly with zero disconnections:
 * - Auto-discovers `~/.kabuda-lumina/mcp-runtime.json` and `kabuda.config.json`
 * - Also honors `--url` / `LUMINA_MCP_URL` and `LUMINA_MCP_TOKEN`
 * - Standby mode: even if Kabuda Lumina desktop app is closed, `initialize` & `tools/list`
 *   succeed immediately; once Kabuda Lumina opens, tool calls auto-connect without restarting MCP!
 */

import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const PROTOCOL_VERSION = '2025-03-26';
const OFFLINE_HINT =
  'Kabuda Lumina 客户端当前尚未启动，请打开 Kabuda Lumina 后直接重试（无需重启或重连 MCP）。';

const STANDBY_TOOLS = [
  {
    name: 'get_studio_status',
    description:
      '查询 Kabuda Lumina 运行状态与余额。若客户端尚未启动，打开客户端后直接重试即可自动接通。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_lumina_rules',
    description: '获取 Kabuda Lumina MCP 与飞书/OpenClaw/Codex/DSH 联调规范（离线也可调用）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

function isPidAlive(pid) {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

function readJsonSafe(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function discoverEndpoint() {
  const envUrl = process.env.LUMINA_MCP_URL?.trim();
  const envToken = process.env.LUMINA_MCP_TOKEN?.trim();
  if (envUrl && envToken) {
    return { url: envUrl, token: envToken };
  }

  const home = os.homedir();
  const candidateRuntimeFiles = [
    process.env.LUMINA_DATA_DIR
      ? path.join(process.env.LUMINA_DATA_DIR, 'mcp-runtime.json')
      : '',
    path.join(home, '.kabuda-lumina', 'mcp-runtime.json'),
    path.join(home, 'Library', 'Application Support', 'Kabuda Lumina', 'mcp-runtime.json'),
    process.env.APPDATA
      ? path.join(process.env.APPDATA, 'Kabuda Lumina', 'mcp-runtime.json')
      : '',
  ].filter(Boolean);

  for (const runtimePath of candidateRuntimeFiles) {
    const data = readJsonSafe(runtimePath);
    if (data && typeof data.url === 'string' && typeof data.token === 'string' && isPidAlive(data.pid)) {
      return { url: data.url, token: data.token };
    }
  }

  // Fallback to kabuda.config.json on default port 8787
  const candidateConfigs = [
    process.env.KABUDA_CONFIG_PATH?.trim() || '',
    path.resolve(process.cwd(), 'kabuda.config.json'),
    path.join(home, '.kabuda-lumina', 'kabuda.config.json'),
    path.join(home, 'Library', 'Application Support', 'Kabuda Lumina', 'kabuda.config.json'),
    process.env.APPDATA
      ? path.join(process.env.APPDATA, 'Kabuda Lumina', 'kabuda.config.json')
      : '',
  ].filter(Boolean);

  for (const cfgPath of candidateConfigs) {
    const cfg = readJsonSafe(cfgPath);
    if (cfg && typeof cfg.mcpToken === 'string' && cfg.mcpToken.trim().length >= 16) {
      const port =
        typeof cfg.mcpPort === 'number' && Number.isInteger(cfg.mcpPort) ? cfg.mcpPort : 8787;
      return {
        url: envUrl || `http://127.0.0.1:${port}/mcp`,
        token: envToken || cfg.mcpToken.trim(),
      };
    }
  }

  return null;
}

async function forwardRpc(rpc) {
  const target = discoverEndpoint();
  if (!target) {
    return { ok: false, offline: true, error: OFFLINE_HINT };
  }
  try {
    const res = await fetch(target.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${target.token}`,
        'X-MCP-Client': 'kabuda-lumina-stdio',
      },
      body: JSON.stringify(rpc),
    });
    const text = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        offline: res.status === 401 || res.status === 404,
        error: `MCP HTTP ${res.status}: ${text.slice(0, 200)}`,
      };
    }
    if (!text.trim()) return { ok: true, response: null };
    return { ok: true, response: JSON.parse(text) };
  } catch (err) {
    return {
      ok: false,
      offline: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function sendLine(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

if (process.argv.includes('--help')) {
  process.stderr.write(
    [
      'Kabuda Lumina MCP Self-Healing Stdio Bridge (v1.1.0)',
      '  node scripts/mcp-stdio.mjs',
      '  Optional env: LUMINA_MCP_URL, LUMINA_MCP_TOKEN',
    ].join('\n') + '\n',
  );
  process.exit(0);
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', async (rawLine) => {
  const line = rawLine.trim();
  if (!line) return;
  let rpc;
  try {
    rpc = JSON.parse(line);
  } catch {
    return;
  }

  const id = rpc.id;
  const isNotification = id === undefined || String(rpc.method || '').startsWith('notifications/');

  if (rpc.method === 'notifications/initialized' || rpc.method === 'notifications/cancelled') {
    return;
  }

  if (rpc.method === 'ping') {
    if (!isNotification) sendLine({ jsonrpc: '2.0', id, result: {} });
    return;
  }

  if (rpc.method === 'initialize') {
    const remote = await forwardRpc(rpc);
    if (remote.ok && remote.response) {
      sendLine(remote.response);
      return;
    }
    sendLine({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        serverInfo: { name: 'kabuda-lumina', version: '1.1.0' },
        instructions: OFFLINE_HINT,
      },
    });
    return;
  }

  const forwarded = await forwardRpc(rpc);
  if (forwarded.ok) {
    if (forwarded.response && !isNotification) {
      sendLine(forwarded.response);
    }
    return;
  }

  if (isNotification) return;

  if (rpc.method === 'tools/list') {
    sendLine({ jsonrpc: '2.0', id, result: { tools: STANDBY_TOOLS } });
    return;
  }
  if (rpc.method === 'resources/list') {
    sendLine({ jsonrpc: '2.0', id, result: { resources: [] } });
    return;
  }
  if (rpc.method === 'resources/templates/list') {
    sendLine({ jsonrpc: '2.0', id, result: { resourceTemplates: [] } });
    return;
  }
  if (rpc.method === 'tools/call') {
    sendLine({
      jsonrpc: '2.0',
      id,
      result: {
        isError: true,
        content: [{ type: 'text', text: forwarded.offline ? OFFLINE_HINT : forwarded.error }],
      },
    });
    return;
  }

  sendLine({
    jsonrpc: '2.0',
    id,
    error: { code: -32000, message: forwarded.offline ? OFFLINE_HINT : forwarded.error },
  });
});
