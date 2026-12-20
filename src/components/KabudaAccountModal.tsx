import React, { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Gift,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import type { KabudaAuthSessionView } from '../services/apiClient';
import { KabudaBrandMark } from './KabudaBrandMark';

interface KabudaAccountModalProps {
  open: boolean;
  onClose: () => void;
  session: KabudaAuthSessionView | null;
  loading: boolean;
  onLoginAccount: (params: { origin?: string; username: string; password: string }) => Promise<boolean>;
  onRegisterAccount: (params: {
    origin?: string;
    username: string;
    password: string;
    email?: string;
  }) => Promise<boolean>;
  onBindApiKey: (params: { origin?: string; apiKey: string }) => Promise<boolean>;
  onRedeemCard: (code: string) => Promise<boolean>;
  onLogout: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

const DEFAULT_PORTAL_URL = 'https://39.96.211.22';
const RECHARGE_SHOP_URL = 'https://wzyp.cn/shop/VU18KPD5';

export const KabudaAccountModal: React.FC<KabudaAccountModalProps> = ({
  open,
  onClose,
  session,
  loading,
  onLoginAccount,
  onRegisterAccount,
  onBindApiKey,
  onRedeemCard,
  onLogout,
  onRefresh,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'apikey' | 'register'>('login');
  const [origin, setOrigin] = useState(session?.origin || DEFAULT_PORTAL_URL);
  const [showGatewayAdvanced, setShowGatewayAdvanced] = useState(false);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [email, setEmail] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [redeemCode, setRedeemCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const isLoggedIn = Boolean(session?.loggedIn);
  const portalUrl = session?.origin || origin || DEFAULT_PORTAL_URL;

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      let ok = false;
      if (authTab === 'login') {
        if (!username.trim() || !password) {
          setErrorMsg('请输入 Kabuda AI 用户名与密码');
          return;
        }
        ok = await onLoginAccount({ origin, username: username.trim(), password });
      } else if (authTab === 'apikey') {
        if (!apiKeyInput.trim()) {
          setErrorMsg('请粘贴以 sk- 开头的 Kabuda AI 专属密钥');
          return;
        }
        ok = await onBindApiKey({ origin, apiKey: apiKeyInput.trim() });
      } else {
        if (!username.trim() || password.length < 6) {
          setErrorMsg('请填写用户名及至少 6 位密码');
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg('两次输入的密码不一致');
          return;
        }
        ok = await onRegisterAccount({
          origin,
          username: username.trim(),
          password,
          email: email.trim() || undefined,
        });
      }
      if (ok) {
        setPassword('');
        setConfirmPassword('');
        setApiKeyInput('');
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemCode.trim()) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const ok = await onRedeemCard(redeemCode.trim());
      if (ok) setRedeemCode('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '卡密兑换失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/45 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[580px] overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-[0_28px_90px_rgba(15,23,42,0.22)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e5e7eb] bg-[#f8f9fb] px-6 py-5">
          <div className="flex items-center gap-3">
            <KabudaBrandMark size={40} />
            <div>
              <h2 className="text-[17px] font-bold tracking-tight text-[#18181b]">
                {isLoggedIn ? 'Kabuda AI 账号与算力中心' : '登录 / 绑定 Kabuda AI 算力枢纽'}
              </h2>
              <p className="mt-0.5 text-[13px] text-[#52525b]">
                人民币透明按量实结 · 失败 100% 自动退费 · 零会员捆绑
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#71717a] hover:bg-[#e5e7eb]/70 hover:text-[#18181b]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          {errorMsg && (
            <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-700">
              {errorMsg}
            </div>
          )}

          {isLoggedIn && session ? (
            <div className="space-y-5">
              {/* Profile Card */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-2.5 w-2.5 rounded-full bg-[#10b981]" />
                    <span className="truncate text-[16px] font-bold text-[#18181b]">
                      {session.userName || 'Kabuda AI 用户'}
                    </span>
                    <span className="rounded-full border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-0.5 text-[12px] font-semibold text-[#2563eb]">
                      {session.mode === 'account' ? '账号已登录' : '密钥直连'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[12.5px] text-[#52525b]">
                    <span>{session.maskedKey}</span>
                    <span>·</span>
                    <span>{session.origin}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void onRefresh()}
                    className="flex h-9 items-center gap-1.5 rounded-full border border-[#d1d5db] bg-white px-3.5 text-[13px] font-medium text-[#18181b] hover:border-[#2563eb]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>同步</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onLogout()}
                    className="flex h-9 items-center gap-1.5 rounded-full border border-red-200 bg-white px-3.5 text-[13px] font-medium text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>退出</span>
                  </button>
                </div>
              </div>

              {/* Balance & Usage Metrics */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5">
                  <div className="flex items-center justify-between text-[13.5px] font-medium text-[#52525b]">
                    <span>当前可用余额</span>
                    <Wallet className="h-4.5 w-4.5 text-[#2563eb]" />
                  </div>
                  <div className="mt-2 font-mono text-[30px] font-bold tracking-tight text-[#18181b]">
                    {session.balanceCny !== null ? `¥${session.balanceCny.toFixed(2)}` : '已直连'}
                  </div>
                  <div className="mt-1.5 text-[12.5px] font-medium text-[#059669]">
                    实时同步 Kabuda 算力网关
                  </div>
                </div>

                <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5">
                  <div className="flex items-center justify-between text-[13.5px] font-medium text-[#52525b]">
                    <span>本令牌累计消耗</span>
                    <CheckCircle2 className="h-4.5 w-4.5 text-[#10b981]" />
                  </div>
                  <div className="mt-2 font-mono text-[30px] font-bold tracking-tight text-[#18181b]">
                    {session.usedCny !== null ? `¥${session.usedCny.toFixed(2)}` : '¥0.00'}
                  </div>
                  <div className="mt-1.5 text-[12.5px] text-[#71717a]">
                    banana-3 / gem-4-neon 全通
                  </div>
                </div>
              </div>

              {/* Redemption Card Recharge */}
              <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-4.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[14px] font-semibold text-[#18181b]">
                    <Gift className="h-4 w-4 text-[#2563eb]" />
                    <span>卡密兑换充值</span>
                  </div>
                  <a
                    href={RECHARGE_SHOP_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#2563eb] hover:underline"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    <span>购买充值卡</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                {session.canRedeemCard ? (
                  <form onSubmit={(e) => void handleRedeem(e)} className="mt-3 flex gap-2.5">
                    <input
                      type="text"
                      value={redeemCode}
                      onChange={(e) => setRedeemCode(e.target.value)}
                      placeholder="粘贴兑换卡密，即时到账余额..."
                      className="h-10 min-w-0 flex-1 rounded-xl border border-[#d1d5db] bg-white px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb]"
                    />
                    <button
                      type="submit"
                      disabled={!redeemCode.trim() || submitting}
                      className="h-10 shrink-0 rounded-xl bg-[#18181b] px-5 text-[13.5px] font-semibold text-white hover:bg-[#27272a] disabled:opacity-45"
                    >
                      {submitting ? '兑换中...' : '立即兑换'}
                    </button>
                  </form>
                ) : (
                  <p className="mt-2.5 text-[13px] leading-relaxed text-[#52525b]">
                    当前通过本地专属 <code className="font-mono text-[#18181b]">sk-...</code> 密钥直连。如需在客户端内直接核销卡密，可退出后改用「账号密码登录」，或前往{' '}
                    <a
                      href={portalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-[#2563eb] underline"
                    >
                      Kabuda 控制台
                    </a>{' '}
                    充值。
                  </p>
                )}
              </div>

              {/* Footer Quick Links */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[13px]">
                <span className="flex items-center gap-1.5 text-[#52525b]">
                  <ShieldCheck className="h-4 w-4 text-[#10b981]" />
                  <span>密钥仅保存在本机配置文件，绝不上传第三方</span>
                </span>
                <a
                  href={portalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#2563eb] hover:underline"
                >
                  <span>打开 Kabuda 控制台</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-4.5">
              {/* 3-Tab Auth Mode Switcher */}
              <div className="grid grid-cols-3 rounded-2xl border border-[#e5e7eb] bg-[#f3f5f8] p-1">
                {(
                  [
                    ['login', '账号登录', LogIn],
                    ['apikey', '密钥直连', KeyRound],
                    ['register', '注册账号', UserPlus],
                  ] as const
                ).map(([id, label, Icon]) => {
                  const active = authTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setAuthTab(id);
                        setErrorMsg(null);
                      }}
                      className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-[13.5px] font-semibold transition-all ${
                        active
                          ? 'bg-[#18181b] text-white shadow-xs'
                          : 'text-[#52525b] hover:text-[#18181b]'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-[#60a5fa]' : ''}`} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={(e) => void handleSubmitAuth(e)} className="space-y-4">
                {authTab === 'login' && (
                  <>
                    <div>
                      <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                        Kabuda AI 用户名
                      </label>
                      <input
                        type="text"
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="请输入你在 Kabuda AI 的登录用户名"
                        className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-4 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                        登录密码
                      </label>
                      <input
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="登录后自动签发并绑定专属 sk-... 密钥"
                        className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-4 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                      />
                    </div>
                  </>
                )}

                {authTab === 'apikey' && (
                  <div>
                    <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                      Kabuda AI 专属密钥（sk-...）
                    </label>
                    <input
                      type="password"
                      autoComplete="off"
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      placeholder="粘贴在 https://39.96.211.22 控制台复制的 sk-... 密钥"
                      className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-4 font-mono text-[13.5px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                    />
                    <p className="mt-2 text-[12.5px] text-[#52525b]">
                      绑定后自动写入本机 <code className="font-mono text-[#18181b]">kabuda.config.json</code>，下次打开免重复配置。
                    </p>
                  </div>
                )}

                {authTab === 'register' && (
                  <>
                    <div className="grid grid-cols-2 gap-3.5">
                      <div>
                        <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                          用户名
                        </label>
                        <input
                          type="text"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="设置登录用户名"
                          className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                          邮箱（选填）
                        </label>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="用于账号标识"
                          className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3.5">
                      <div>
                        <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                          密码（至少 6 位）
                        </label>
                        <input
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="设置登录密码"
                          className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                          确认密码
                        </label>
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="再次输入密码"
                          className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <button
                    type="button"
                    onClick={() => setShowGatewayAdvanced((v) => !v)}
                    className="text-[12.5px] font-medium text-[#52525b] hover:text-[#18181b]"
                  >
                    {showGatewayAdvanced ? '▾ 隐藏网关地址设置' : `▸ 网关地址：${origin}（点击可自定义）`}
                  </button>
                  {showGatewayAdvanced && (
                    <input
                      type="url"
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                      placeholder="https://39.96.211.22"
                      className="mt-2 h-10 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 font-mono text-[13px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                    />
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#18181b] text-[14.5px] font-semibold text-white shadow-sm transition-all hover:bg-[#27272a] disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4.5 w-4.5 animate-spin text-[#60a5fa]" />
                  ) : (
                    <Sparkles className="h-4.5 w-4.5 text-[#60a5fa]" />
                  )}
                  <span>
                    {submitting
                      ? '正在验证并同步模型...'
                      : authTab === 'login'
                        ? '登录并自动绑定算力密钥'
                        : authTab === 'apikey'
                          ? '一键绑定密钥并加载全部模型'
                          : '注册并自动登录绑定密钥'}
                  </span>
                </button>
              </form>

              <div className="flex items-center justify-between border-t border-[#e5e7eb] pt-3.5 text-[13px] text-[#52525b]">
                <a
                  href={portalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#18181b] hover:text-[#2563eb] hover:underline"
                >
                  <span>前往 Kabuda 控制台</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <a
                  href={RECHARGE_SHOP_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#2563eb] hover:underline"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  <span>购买算力充值卡</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
