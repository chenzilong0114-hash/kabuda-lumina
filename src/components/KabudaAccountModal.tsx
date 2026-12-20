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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] overflow-hidden rounded-3xl border border-[#e5e2da] bg-white shadow-[0_28px_90px_rgba(24,24,27,0.22)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#eceae4] bg-[#faf9f6] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#18181b] text-white shadow-xs">
              <Sparkles className="h-4.5 w-4.5 text-[#e6c998]" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-[#18181b]">
                {isLoggedIn ? 'Kabuda AI 账号与算力中心' : '登录 / 绑定 Kabuda AI 算力枢纽'}
              </h2>
              <p className="text-[11px] text-[#71717a]">
                人民币透明按量实结 · 失败 100% 自动退费 · 零会员捆绑
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#8c8c96] hover:bg-[#efede7] hover:text-[#18181b]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          {errorMsg && (
            <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12px] text-red-700">
              {errorMsg}
            </div>
          )}

          {isLoggedIn && session ? (
            <div className="space-y-5">
              {/* Profile Card */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5e2da] bg-[#faf9f6] p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                    <span className="truncate text-[14px] font-bold text-[#18181b]">
                      {session.userName || 'Kabuda AI 用户'}
                    </span>
                    <span className="rounded-full bg-[#18181b] px-2 py-0.5 text-[10px] font-medium text-[#e6c998]">
                      {session.mode === 'account' ? '账号已登录' : '密钥直连'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#71717a]">
                    <span>{session.maskedKey}</span>
                    <span>·</span>
                    <span>{session.origin}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void onRefresh()}
                    className="flex h-8 items-center gap-1 rounded-full border border-[#dfdcd4] bg-white px-3 text-[11.5px] font-medium text-[#27272a] hover:border-[#18181b]"
                  >
                    <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                    <span>同步</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onLogout()}
                    className="flex h-8 items-center gap-1 rounded-full border border-red-200 bg-white px-3 text-[11.5px] font-medium text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="h-3 w-3" />
                    <span>退出</span>
                  </button>
                </div>
              </div>

              {/* Balance & Usage Metrics */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-[#e5e2da] bg-white p-4">
                  <div className="flex items-center justify-between text-[11.5px] text-[#71717a]">
                    <span>当前可用余额</span>
                    <Wallet className="h-4 w-4 text-[#9a7748]" />
                  </div>
                  <div className="mt-2 font-mono text-[26px] font-bold tracking-tight text-[#18181b]">
                    {session.balanceCny !== null ? `¥${session.balanceCny.toFixed(2)}` : '已直连'}
                  </div>
                  <div className="mt-1 text-[11px] text-emerald-600">
                    实时同步 Kabuda 算力网关
                  </div>
                </div>

                <div className="rounded-2xl border border-[#e5e2da] bg-white p-4">
                  <div className="flex items-center justify-between text-[11.5px] text-[#71717a]">
                    <span>本令牌累计消耗</span>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-2 font-mono text-[26px] font-bold tracking-tight text-[#18181b]">
                    {session.usedCny !== null ? `¥${session.usedCny.toFixed(2)}` : '¥0.00'}
                  </div>
                  <div className="mt-1 text-[11px] text-[#8c8c96]">
                    nano-banana-3 / gem-4-neon 全通
                  </div>
                </div>
              </div>

              {/* Redemption Card Recharge */}
              <div className="rounded-2xl border border-[#eceae4] bg-[#faf9f6] p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#18181b]">
                    <Gift className="h-3.5 w-3.5 text-[#9a7748]" />
                    <span>卡密兑换充值</span>
                  </div>
                  <a
                    href={RECHARGE_SHOP_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9a7748] hover:underline"
                  >
                    <CreditCard className="h-3 w-3" />
                    <span>购买充值卡</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>

                {session.canRedeemCard ? (
                  <form onSubmit={(e) => void handleRedeem(e)} className="mt-2.5 flex gap-2">
                    <input
                      type="text"
                      value={redeemCode}
                      onChange={(e) => setRedeemCode(e.target.value)}
                      placeholder="粘贴兑换卡密，即时到账余额..."
                      className="h-9 min-w-0 flex-1 rounded-xl border border-[#dcd9d0] bg-white px-3 text-[12px] text-[#18181b] outline-none focus:border-[#18181b]"
                    />
                    <button
                      type="submit"
                      disabled={!redeemCode.trim() || submitting}
                      className="h-9 shrink-0 rounded-xl bg-[#18181b] px-4 text-[12px] font-semibold text-white hover:bg-[#27272a] disabled:opacity-45"
                    >
                      {submitting ? '兑换中...' : '立即兑换'}
                    </button>
                  </form>
                ) : (
                  <p className="mt-2 text-[11.5px] leading-relaxed text-[#71717a]">
                    当前通过本地专属 <code className="font-mono text-[#18181b]">sk-...</code> 密钥直连。如需在客户端内直接核销卡密，可退出后改用「账号密码登录」，或直接前往{' '}
                    <a
                      href={portalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-[#18181b] underline"
                    >
                      Kabuda 控制台
                    </a>{' '}
                    充值。
                  </p>
                )}
              </div>

              {/* Footer Quick Links */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11.5px]">
                <span className="flex items-center gap-1.5 text-[#71717a]">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span>密钥仅保存在本机配置文件，绝不上传第三方</span>
                </span>
                <a
                  href={portalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#18181b] hover:underline"
                >
                  <span>打开 Kabuda 控制台</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* 3-Tab Auth Mode Switcher */}
              <div className="grid grid-cols-3 rounded-2xl border border-[#e5e2da] bg-[#f5f4f0] p-1">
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
                      className={`flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12px] font-semibold transition-all ${
                        active
                          ? 'bg-[#18181b] text-white shadow-xs'
                          : 'text-[#52525b] hover:text-[#18181b]'
                      }`}
                    >
                      <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#e6c998]' : ''}`} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={(e) => void handleSubmitAuth(e)} className="space-y-3.5">
                {authTab === 'login' && (
                  <>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-semibold text-[#3f3f46]">
                        Kabuda AI 用户名
                      </label>
                      <input
                        type="text"
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="请输入你在 Kabuda AI (New API) 的登录用户名"
                        className="h-10 w-full rounded-xl border border-[#dcd9d0] bg-[#faf9f6] px-3.5 text-[13px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-semibold text-[#3f3f46]">
                        登录密码
                      </label>
                      <input
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="登录后自动签发并绑定专属 sk-... 密钥"
                        className="h-10 w-full rounded-xl border border-[#dcd9d0] bg-[#faf9f6] px-3.5 text-[13px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
                      />
                    </div>
                  </>
                )}

                {authTab === 'apikey' && (
                  <div>
                    <label className="mb-1 block text-[11.5px] font-semibold text-[#3f3f46]">
                      Kabuda AI 专属密钥（sk-...）
                    </label>
                    <input
                      type="password"
                      autoComplete="off"
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      placeholder="粘贴在 https://39.96.211.22 控制台复制的 sk-... 密钥"
                      className="h-10 w-full rounded-xl border border-[#dcd9d0] bg-[#faf9f6] px-3.5 font-mono text-[12.5px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
                    />
                    <p className="mt-1.5 text-[11px] text-[#71717a]">
                      绑定后自动写入本机 <code className="font-mono">kabuda.config.json</code>，下次打开免重复配置。
                    </p>
                  </div>
                )}

                {authTab === 'register' && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-[11.5px] font-semibold text-[#3f3f46]">
                          用户名
                        </label>
                        <input
                          type="text"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="设置登录用户名"
                          className="h-10 w-full rounded-xl border border-[#dcd9d0] bg-[#faf9f6] px-3 text-[12.5px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11.5px] font-semibold text-[#3f3f46]">
                          邮箱（选填）
                        </label>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="用于账号标识"
                          className="h-10 w-full rounded-xl border border-[#dcd9d0] bg-[#faf9f6] px-3 text-[12.5px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-[11.5px] font-semibold text-[#3f3f46]">
                          密码（至少 6 位）
                        </label>
                        <input
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="设置登录密码"
                          className="h-10 w-full rounded-xl border border-[#dcd9d0] bg-[#faf9f6] px-3 text-[12.5px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11.5px] font-semibold text-[#3f3f46]">
                          确认密码
                        </label>
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="再次输入密码"
                          className="h-10 w-full rounded-xl border border-[#dcd9d0] bg-[#faf9f6] px-3 text-[12.5px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* Collapsible Custom Gateway Origin */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowGatewayAdvanced((v) => !v)}
                    className="text-[11px] font-medium text-[#71717a] hover:text-[#18181b]"
                  >
                    {showGatewayAdvanced ? '▾ 隐藏网关地址设置' : `▸ 网关地址：${origin}（点击可自定义）`}
                  </button>
                  {showGatewayAdvanced && (
                    <input
                      type="url"
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                      placeholder="https://39.96.211.22"
                      className="mt-1.5 h-9 w-full rounded-xl border border-[#dcd9d0] bg-[#faf9f6] px-3 font-mono text-[12px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
                    />
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#18181b] text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-[#27272a] disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#e6c998]" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-[#e6c998]" />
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

              <div className="flex items-center justify-between border-t border-[#f0eee8] pt-3 text-[11.5px] text-[#71717a]">
                <a
                  href={portalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#18181b] hover:underline"
                >
                  <span>前往 Kabuda 控制台</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={RECHARGE_SHOP_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#9a7748] hover:underline"
                >
                  <CreditCard className="h-3 w-3" />
                  <span>购买算力充值卡</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
