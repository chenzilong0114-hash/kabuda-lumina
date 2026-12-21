/**
 * Kabuda Lumina — Kabuda AI (New API) Auth & Local Zero-Config Store
 *
 * 100% aligned with Kabuda Canvas & New API (`https://39.96.211.22`) conventions:
 * - Zero-config bootstrap from `kabuda.config.json` (or `.env` `KABUDA_API_KEY`)
 * - 3 seamless login flows:
 *   1) Account + Password (`/api/user/login` -> auto-fetches or creates default `sk-...` key)
 *   2) Register new account (`/api/user/register` -> auto-login & key issuance)
 *   3) Direct API Key (`sk-...` -> live verification via `/api/usage/token/`)
 * - Redemption card top-up (`/api/user/topup`)
 * - Strict secret hygiene: raw `sk-...` keys are NEVER returned to the frontend or logged!
 */

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_KABUDA_ORIGIN = 'https://39.96.211.22';
const QUOTA_PER_CNY = 500_000;

export interface PersistedKabudaConfig {
  baseUrl: string;
  apiKey: string;
  mode?: 'account' | 'apikey';
  userName?: string;
  email?: string;
  userId?: number;
  accessToken?: string;
  mcpToken?: string;
  mcpPort?: number;
  updatedAt?: number;
}

export interface KabudaAuthSessionView {
  loggedIn: boolean;
  mode: 'account' | 'apikey' | 'none';
  origin: string;
  baseUrlV1: string;
  userName: string;
  email?: string;
  maskedKey: string;
  balanceCny: number | null;
  usedCny: number | null;
  configSource: string;
  canRedeemCard: boolean;
}

export function normalizeGatewayOrigin(raw?: string | null): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return DEFAULT_KABUDA_ORIGIN;
  const stripped = value.replace(/\/v1\/?$/i, '').replace(/\/+$/, '');
  try {
    const parsed = new URL(stripped);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_KABUDA_ORIGIN;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_KABUDA_ORIGIN;
  }
}

export function normalizeApiKey(raw?: string | null): string {
  const cleaned =
    typeof raw === 'string' ? raw.trim().replace(/^Bearer\s+/i, '').trim() : '';
  if (!cleaned) return '';
  return cleaned.startsWith('sk-') ? cleaned : `sk-${cleaned}`;
}

export function maskApiKey(key?: string | null): string {
  const k = (key ?? '').trim();
  if (!k) return '';
  if (k.length <= 10) return 'sk-••••';
  return `${k.slice(0, 7)}••••${k.slice(-4)}`;
}

function quotaToCny(quota: unknown): number {
  const n = Number(quota);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Number((n / QUOTA_PER_CNY).toFixed(2));
}

function getCandidateConfigPaths(): string[] {
  const dataDir = process.env.LUMINA_DATA_DIR?.trim();
  const explicit = process.env.KABUDA_CONFIG_PATH?.trim();
  const homeConfig = path.join(os.homedir(), '.kabuda-lumina', 'kabuda.config.json');
  const cwdConfig = path.resolve(process.cwd(), 'kabuda.config.json');
  return [
    ...new Set(
      [
        explicit,
        dataDir ? path.join(dataDir, 'kabuda.config.json') : '',
        cwdConfig,
        homeConfig,
      ].filter((p): p is string => Boolean(p)),
    ),
  ];
}

export function getWritableConfigPath(): string {
  const explicit = process.env.KABUDA_CONFIG_PATH?.trim();
  if (explicit) return explicit;
  const dataDir = process.env.LUMINA_DATA_DIR?.trim();
  if (dataDir) return path.join(dataDir, 'kabuda.config.json');
  // In packaged Electron apps or read-only app directories, prefer user's home folder
  if (process.env.LUMINA_DESKTOP === '1') {
    return path.join(os.homedir(), '.kabuda-lumina', 'kabuda.config.json');
  }
  return path.resolve(process.cwd(), 'kabuda.config.json');
}

export function loadLocalKabudaConfig(): {
  config: PersistedKabudaConfig | null;
  source: string;
} {
  for (const filePath of getCandidateConfigPaths()) {
    if (!existsSync(filePath)) continue;
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const apiKey = normalizeApiKey(
        String(raw.apiKey ?? raw.api_key ?? raw.token ?? ''),
      );
      const baseUrl = normalizeGatewayOrigin(
        String(raw.baseUrl ?? raw.apiUrl ?? raw.origin ?? ''),
      );
      if (!apiKey) continue;
      return {
        config: {
          baseUrl,
          apiKey,
          mode: raw.mode === 'account' ? 'account' : 'apikey',
          userName:
            typeof raw.userName === 'string' && raw.userName.trim()
              ? raw.userName.trim()
              : undefined,
          email:
            typeof raw.email === 'string' && raw.email.trim()
              ? raw.email.trim()
              : undefined,
          userId:
            typeof raw.userId === 'number' && Number.isFinite(raw.userId)
              ? raw.userId
              : undefined,
          accessToken:
            typeof raw.accessToken === 'string' && raw.accessToken.trim()
              ? raw.accessToken.trim()
              : undefined,
          mcpToken:
            typeof raw.mcpToken === 'string' && raw.mcpToken.trim()
              ? raw.mcpToken.trim()
              : undefined,
          mcpPort:
            typeof raw.mcpPort === 'number' && Number.isInteger(raw.mcpPort)
              ? raw.mcpPort
              : undefined,
          updatedAt:
            typeof raw.updatedAt === 'number' ? raw.updatedAt : undefined,
        },
        source: filePath,
      };
    } catch {
      // Ignore malformed local config file
    }
  }

  const envKey = normalizeApiKey(process.env.KABUDA_API_KEY);
  const envOrigin = normalizeGatewayOrigin(
    process.env.KABUDA_ORIGIN ||
      process.env.KABUDA_API_URL ||
      process.env.KABUDA_BASE_URL,
  );
  if (envKey) {
    return {
      config: {
        baseUrl: envOrigin,
        apiKey: envKey,
        mode: 'apikey',
        userName: 'Kabuda AI 专属密钥',
      },
      source: 'env:KABUDA_API_KEY',
    };
  }

  return { config: null, source: 'none' };
}

export function saveLocalKabudaConfig(config: PersistedKabudaConfig): string {
  const targetPath = getWritableConfigPath();
  const dir = path.dirname(targetPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  let existingMcpToken: string | undefined;
  let existingMcpPort: number | undefined;
  if (existsSync(targetPath)) {
    try {
      const prev = JSON.parse(readFileSync(targetPath, 'utf8')) as Record<string, unknown>;
      if (typeof prev.mcpToken === 'string' && prev.mcpToken.trim()) {
        existingMcpToken = prev.mcpToken.trim();
      }
      if (typeof prev.mcpPort === 'number' && Number.isInteger(prev.mcpPort)) {
        existingMcpPort = prev.mcpPort;
      }
    } catch {
      // ignore
    }
  }
  const payload: PersistedKabudaConfig = {
    baseUrl: normalizeGatewayOrigin(config.baseUrl),
    apiKey: normalizeApiKey(config.apiKey),
    mode: config.mode ?? 'apikey',
    userName: config.userName,
    email: config.email,
    userId: config.userId,
    accessToken: config.accessToken,
    mcpToken: config.mcpToken || existingMcpToken,
    mcpPort: config.mcpPort ?? existingMcpPort,
    updatedAt: Date.now(),
  };
  writeFileSync(targetPath, `${JSON.stringify(payload, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  return targetPath;
}

export function clearLocalKabudaConfig(): void {
  const targetPath = getWritableConfigPath();
  if (existsSync(targetPath)) {
    try {
      let existingMcpToken: string | undefined;
      let existingMcpPort: number | undefined;
      try {
        const prev = JSON.parse(readFileSync(targetPath, 'utf8')) as Record<string, unknown>;
        if (typeof prev.mcpToken === 'string' && prev.mcpToken.trim()) {
          existingMcpToken = prev.mcpToken.trim();
        }
        if (typeof prev.mcpPort === 'number' && Number.isInteger(prev.mcpPort)) {
          existingMcpPort = prev.mcpPort;
        }
      } catch {
        // ignore
      }
      writeFileSync(
        targetPath,
        `${JSON.stringify(
          {
            baseUrl: DEFAULT_KABUDA_ORIGIN,
            apiKey: '',
            ...(existingMcpToken ? { mcpToken: existingMcpToken } : {}),
            ...(existingMcpPort ? { mcpPort: existingMcpPort } : {}),
          },
          null,
          2,
        )}\n`,
        { encoding: 'utf8', mode: 0o600 },
      );
    } catch {
      // ignore
    }
  }
}

export function getLuminaDataRoot(): string {
  const explicit = process.env.LUMINA_DATA_DIR?.trim();
  if (explicit) return explicit;
  return path.join(os.homedir(), '.kabuda-lumina');
}

function readRawConfigJson(filePath: string): Record<string, unknown> {
  if (!existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Ensures a persistent cryptographically strong MCP Bearer token exists
 * across restarts and survives Kabuda account logout/re-login.
 */
export function ensurePersistentMcpToken(): string {
  const envToken = process.env.LUMINA_MCP_TOKEN?.trim();
  if (envToken && envToken.length >= 16) return envToken;

  for (const filePath of getCandidateConfigPaths()) {
    const raw = readRawConfigJson(filePath);
    if (typeof raw.mcpToken === 'string' && raw.mcpToken.trim().length >= 24) {
      return raw.mcpToken.trim();
    }
  }

  const generated = `kbl_${randomBytes(24).toString('hex')}`;
  persistMcpToken(generated);
  return generated;
}

export function persistMcpToken(token: string, port?: number): string {
  const targetPath = getWritableConfigPath();
  const dir = path.dirname(targetPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const raw = readRawConfigJson(targetPath);
  const next = {
    baseUrl: DEFAULT_KABUDA_ORIGIN,
    apiKey: '',
    ...raw,
    mcpToken: token,
    ...(port ? { mcpPort: port } : {}),
    updatedAt: Date.now(),
  };
  writeFileSync(targetPath, `${JSON.stringify(next, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  return token;
}

export function regenerateMcpToken(port?: number): string {
  const nextToken = `kbl_${randomBytes(24).toString('hex')}`;
  persistMcpToken(nextToken, port);
  return nextToken;
}

export function maskMcpToken(token: string): string {
  const t = token.trim();
  if (t.length <= 12) return 'kbl_••••';
  return `${t.slice(0, 8)}••••••••${t.slice(-6)}`;
}

export function writeMcpRuntimeFile(params: {
  port: number;
  host?: string;
  token: string;
}): string {
  const host = params.host === '0.0.0.0' || !params.host ? '127.0.0.1' : params.host;
  const runtimeDir = getLuminaDataRoot();
  if (!existsSync(runtimeDir)) {
    mkdirSync(runtimeDir, { recursive: true });
  }
  const runtimePath = path.join(runtimeDir, 'mcp-runtime.json');
  const payload = {
    pid: process.pid,
    port: params.port,
    url: `http://${host}:${params.port}/mcp`,
    apiBaseUrl: `http://${host}:${params.port}`,
    token: params.token,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(runtimePath, `${JSON.stringify(payload, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  return runtimePath;
}

interface NewApiEnvelope<T> {
  success?: boolean;
  message?: string;
  data?: T;
}

async function requestNewApiJson<T>(input: {
  origin: string;
  apiPath: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  bearer?: string;
  userId?: number;
  timeoutMs?: number;
}): Promise<T> {
  const cleanOrigin = normalizeGatewayOrigin(input.origin);
  const fullUrl = new URL(input.apiPath, `${cleanOrigin}/`);
  const isHttps = fullUrl.protocol === 'https:';
  const payload =
    input.body === undefined ? undefined : Buffer.from(JSON.stringify(input.body), 'utf8');

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (payload) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = String(payload.byteLength);
  }
  if (input.bearer) {
    headers.Authorization = `Bearer ${input.bearer}`;
  }
  if (input.userId) {
    headers['New-Api-User'] = String(input.userId);
  }

  const maxRetries = 3;
  const backoffsMs = [400, 1000, 2000];
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const agent = isHttps
      ? new https.Agent({
          rejectUnauthorized: false,
          keepAlive: false,
          maxCachedSessions: 0,
          ...(attempt === maxRetries ? { minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' } : {}),
        })
      : new http.Agent({ keepAlive: false });

    try {
      return await new Promise<T>((resolve, reject) => {
        const req = (isHttps ? https : http).request(
          fullUrl,
          {
            method: input.method ?? 'GET',
            headers,
            agent,
            timeout: input.timeoutMs ?? 25_000,
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer) => chunks.push(chunk));
            res.on('end', () => {
              const text = Buffer.concat(chunks).toString('utf8');
              const status = res.statusCode ?? 502;
              let parsed: NewApiEnvelope<T> | undefined;
              try {
                parsed = JSON.parse(text) as NewApiEnvelope<T>;
              } catch {
                reject(
                  new Error(
                    status >= 200 && status < 300
                      ? 'Kabuda AI 网关返回格式异常'
                      : `Kabuda AI 请求失败 (HTTP ${status})`,
                  ),
                );
                return;
              }
              if (status < 200 || status >= 300 || parsed?.success === false) {
                reject(
                  new Error(parsed?.message || `Kabuda AI 请求失败 (HTTP ${status})`),
                );
                return;
              }
              resolve((parsed?.data ?? parsed) as T);
            });
          },
        );

        req.on('timeout', () => {
          req.destroy(new Error('连接 Kabuda AI 网关超时，请检查网络后重试'));
        });
        req.on('error', (err) => {
          (err as Error & { __socketError?: boolean }).__socketError = true;
          reject(err);
        });
        if (payload) req.write(payload);
        req.end();
      });
    } catch (err) {
      const rawErr = err instanceof Error ? err : new Error(String(err));
      const isSocketErr = Boolean((rawErr as Error & { __socketError?: boolean }).__socketError);
      const isTlsOrPreConnect =
        isSocketErr &&
        /Client network socket disconnected before secure TLS connection was established|TLS handshake|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket hang up|ERR_TLS_|ERR_SSL_/i.test(
          `${(rawErr as NodeJS.ErrnoException).code ?? ''} ${rawErr.message}`,
        );
      if (isTlsOrPreConnect && attempt < maxRetries) {
        lastError = rawErr;
        await new Promise((r) => setTimeout(r, backoffsMs[attempt] ?? 1200));
        continue;
      }
      if (isTlsOrPreConnect) {
        throw new Error(
          `网络加密握手被中断（已自动重试 ${maxRetries} 次）。如果你开启了小火箭 / Clash / VPN，建议将 ${fullUrl.hostname} 设为「直连」后重试。（${rawErr.message}）`,
        );
      }
      if (isSocketErr) {
        throw new Error(`无法连接 Kabuda AI 网关：${rawErr.message}`);
      }
      throw rawErr;
    } finally {
      try {
        agent.destroy();
      } catch {
        // ignore
      }
    }
  }

  throw lastError ?? new Error('无法连接 Kabuda AI 网关');
}

export async function verifyKabudaApiKey(
  origin: string,
  rawApiKey: string,
): Promise<{
  apiKey: string;
  origin: string;
  name: string;
  balanceCny: number;
  usedCny: number;
}> {
  const cleanOrigin = normalizeGatewayOrigin(origin);
  const apiKey = normalizeApiKey(rawApiKey);
  if (!apiKey || apiKey.length < 12) {
    throw new Error('请输入有效的 Kabuda AI 密钥（以 sk- 开头）');
  }
  const usage = await requestNewApiJson<{
    name?: string;
    total_available?: number;
    total_used?: number;
    unlimited_quota?: boolean;
    user_quota?: { total_available?: number; total_used?: number };
  }>({
    origin: cleanOrigin,
    apiPath: '/api/usage/token/',
    bearer: apiKey,
  });

  const unlimited = Boolean(usage?.unlimited_quota);
  const tokenAvail = Number(usage?.total_available ?? 0);
  const userAvail = Number(usage?.user_quota?.total_available ?? 0);
  const avail = unlimited
    ? userAvail > 0
      ? userAvail
      : tokenAvail
    : userAvail > 0 && tokenAvail > 0
      ? Math.min(tokenAvail, userAvail)
      : tokenAvail || userAvail;

  const tokenUsed = Number(usage?.total_used ?? 0);
  const userUsed = Number(usage?.user_quota?.total_used ?? 0);
  const used = unlimited && userUsed > 0 ? userUsed : tokenUsed || userUsed;

  return {
    apiKey,
    origin: cleanOrigin,
    name: usage?.name?.trim() || 'Kabuda AI 密钥用户',
    balanceCny: quotaToCny(avail),
    usedCny: quotaToCny(used),
  };
}

interface NewApiTokenItem {
  id: number;
  key?: string;
  name?: string;
  status?: number;
}

async function ensureUserApiKey(
  origin: string,
  accessToken: string,
  userId: number,
): Promise<string> {
  const listPage = await requestNewApiJson<{ items?: NewApiTokenItem[] } | NewApiTokenItem[]>({
    origin,
    apiPath: '/api/token/?p=1&size=50',
    bearer: accessToken,
    userId,
  });
  let items = Array.isArray(listPage) ? listPage : (listPage?.items ?? []);
  let active = items.find((item) => item.status === 1);

  if (!active) {
    await requestNewApiJson<unknown>({
      origin,
      apiPath: '/api/token/',
      method: 'POST',
      bearer: accessToken,
      userId,
      body: {
        name: 'Kabuda Lumina 专属密钥',
        remain_quota: 0,
        expired_time: -1,
        unlimited_quota: true,
        model_limits_enabled: false,
        model_limits: '',
        group: 'default',
        allow_ips: '',
      },
    });
    const refreshed = await requestNewApiJson<{ items?: NewApiTokenItem[] } | NewApiTokenItem[]>({
      origin,
      apiPath: '/api/token/?p=1&size=20',
      bearer: accessToken,
      userId,
    });
    items = Array.isArray(refreshed) ? refreshed : (refreshed?.items ?? []);
    active = items.find((item) => item.status === 1) ?? items[0];
  }

  if (!active) {
    throw new Error('未能自动签发密钥，请前往 Kabuda 控制台创建一个令牌后使用「密钥直连」');
  }

  const keyRes = await requestNewApiJson<{ key?: string }>({
    origin,
    apiPath: `/api/token/${active.id}/key`,
    method: 'POST',
    bearer: accessToken,
    userId,
    body: {},
  }).catch(() => ({ key: active?.key }));

  const raw = (keyRes?.key || active.key || '').trim();
  if (!raw) {
    throw new Error('无法读取账户令牌，请在控制台复制 sk-... 后使用「密钥直连」登录');
  }
  return normalizeApiKey(raw);
}

export async function loginWithKabudaAccount(params: {
  origin?: string;
  username: string;
  password: string;
}): Promise<{ config: PersistedKabudaConfig; balanceCny: number; usedCny: number }> {
  const origin = normalizeGatewayOrigin(params.origin);
  const username = params.username.trim();
  const password = params.password;
  if (!username || !password) {
    throw new Error('请输入 Kabuda AI 用户名与密码');
  }

  const loginData = await requestNewApiJson<{
    access_token?: string;
    user?: {
      id: number;
      username?: string;
      display_name?: string;
      email?: string;
      quota?: number;
      used_quota?: number;
    };
    require_2fa?: boolean;
    require_verification?: boolean;
  }>({
    origin,
    apiPath: '/api/user/login',
    method: 'POST',
    body: { username, password },
  });

  if (loginData?.require_2fa || loginData?.require_verification) {
    throw new Error(
      `该账号开启了二次验证，请前往 ${origin} 复制 sk-... 密钥后使用「密钥直连」登录`,
    );
  }

  const accessToken = loginData?.access_token?.trim();
  const user = loginData?.user;
  if (!accessToken || !user?.id) {
    throw new Error('账号登录响应缺少凭证，请核对用户名和密码后重试');
  }

  const apiKey = await ensureUserApiKey(origin, accessToken, user.id);
  const displayName = user.display_name?.trim() || user.username?.trim() || username;
  const verified = await verifyKabudaApiKey(origin, apiKey).catch(() => ({
    balanceCny: quotaToCny(user.quota),
    usedCny: quotaToCny(user.used_quota),
  }));

  const config: PersistedKabudaConfig = {
    baseUrl: origin,
    apiKey,
    mode: 'account',
    userName: displayName,
    email: user.email?.trim() || undefined,
    userId: user.id,
    accessToken,
  };
  saveLocalKabudaConfig(config);

  return {
    config,
    balanceCny: verified.balanceCny,
    usedCny: verified.usedCny,
  };
}

export async function registerKabudaAccount(params: {
  origin?: string;
  username: string;
  password: string;
  email?: string;
  affCode?: string;
}): Promise<{ config: PersistedKabudaConfig; balanceCny: number; usedCny: number }> {
  const origin = normalizeGatewayOrigin(params.origin);
  const username = params.username.trim();
  if (!username || params.password.length < 6) {
    throw new Error('请填写用户名及至少 6 位登录密码');
  }

  await requestNewApiJson<unknown>({
    origin,
    apiPath: '/api/user/register',
    method: 'POST',
    body: {
      username,
      password: params.password,
      email: params.email?.trim() || '',
      aff_code: params.affCode?.trim() || '',
    },
  });

  return loginWithKabudaAccount({
    origin,
    username,
    password: params.password,
  });
}

export async function redeemKabudaCard(
  config: PersistedKabudaConfig,
  redemptionCode: string,
): Promise<{ addedCny: number }> {
  const key = redemptionCode.trim();
  if (!key) throw new Error('请输入有效的充值卡密');
  if (!config.accessToken || !config.userId) {
    throw new Error(
      `当前为纯密钥直连模式，请使用「账号密码登录」或前往 ${config.baseUrl} 网页控制台兑换充值卡`,
    );
  }
  const addedQuota = await requestNewApiJson<number>({
    origin: config.baseUrl,
    apiPath: '/api/user/topup',
    method: 'POST',
    bearer: config.accessToken,
    userId: config.userId,
    body: { key },
  });
  return { addedCny: quotaToCny(addedQuota) };
}
