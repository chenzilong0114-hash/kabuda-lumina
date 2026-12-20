import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Dna,
  Globe,
  Loader2,
  Maximize2,
  MousePointer2,
  Pin,
  RotateCw,
  Search,
  X,
} from 'lucide-react';

export interface LiveBrowserCursor {
  nx: number;
  ny: number;
  label?: string;
}

export interface LiveBrowserState {
  ready: boolean;
  busy: boolean;
  url: string;
  title: string;
  statusText: string;
  frameDataUrl?: string;
  cursor?: LiveBrowserCursor | null;
  osPlatform: string;
  engineLabel: string;
  updatedAt: number;
}

const DEFAULT_BROWSER_STATE: LiveBrowserState = {
  ready: false,
  busy: false,
  url: 'about:blank',
  title: 'Lumina 内置跨平台浏览器',
  statusText: '内置浏览器就绪（Windows / macOS 通用）',
  osPlatform: '',
  engineLabel: 'Built-in Chromium',
  updatedAt: 0,
};

const QUICK_SITES = [
  { label: '淘宝搜索', url: 'https://s.taobao.com/search?q=极简真皮女包' },
  { label: '小红书视觉', url: 'https://www.xiaohongshu.com/explore' },
  { label: 'Apple 官网 KV', url: 'https://www.apple.com.cn/airpods-max/' },
  {
    label: '必应 KV 检索',
    url: 'https://cn.bing.com/images/search?q=Songmont+山下有松+电商KV海报',
  },
];

function formatCompactHost(rawUrl: string): string {
  if (!rawUrl || rawUrl === 'about:blank') return '内置浏览器待命';
  try {
    const u = new URL(rawUrl);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname.slice(0, 22)}`;
  } catch {
    return rawUrl.slice(0, 32);
  }
}

/**
 * Shared Live SSE Hook subscribing to `GET /api/browser/stream`.
 * Automatically reveals the bottom mini preview box whenever the Agent starts
 * a browser task (`busy === true`)!
 */
export function useLiveBuiltinBrowser() {
  const [liveState, setLiveState] = useState<LiveBrowserState>(DEFAULT_BROWSER_STATE);
  const [miniPreviewVisible, setMiniPreviewVisible] = useState(false);
  const [expandedModalOpen, setExpandedModalOpen] = useState(false);
  const prevBusyRef = useRef(false);

  useEffect(() => {
    let closed = false;
    let es: EventSource | null = null;

    const connect = () => {
      if (closed) return;
      es = new EventSource('/api/browser/stream');
      es.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as LiveBrowserState;
          setLiveState(parsed);
          if (parsed.busy && !prevBusyRef.current) {
            setMiniPreviewVisible(true);
          }
          prevBusyRef.current = parsed.busy;
        } catch {
          // Ignore malformed event
        }
      };
      es.onerror = () => {
        es?.close();
        if (!closed) {
          window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      es?.close();
    };
  }, []);

  const navigateTo = useCallback(async (url: string) => {
    if (!url.trim()) return;
    setMiniPreviewVisible(true);
    try {
      const resp = await fetch('/api/browser/navigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = (await resp.json()) as { ok?: boolean; state?: LiveBrowserState };
      if (data.state) setLiveState(data.state);
    } catch {
      // Ignore
    }
  }, []);

  const sendInteraction = useCallback(
    async (payload: {
      type: 'click' | 'wheel' | 'type' | 'key' | 'back' | 'forward' | 'reload';
      nx?: number;
      ny?: number;
      deltaX?: number;
      deltaY?: number;
      text?: string;
      key?: string;
    }) => {
      try {
        const resp = await fetch('/api/browser/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await resp.json()) as { ok?: boolean; state?: LiveBrowserState };
        if (data.state) setLiveState(data.state);
      } catch {
        // Ignore
      }
    },
    [],
  );

  return {
    liveState,
    miniPreviewVisible,
    setMiniPreviewVisible,
    expandedModalOpen,
    setExpandedModalOpen,
    navigateTo,
    sendInteraction,
  };
}

/* ============================================================================
 * 1) Bottom Live Working Preview Card (Sits right above Agent Chat Composer!)
 * ============================================================================ */

interface BuiltinBrowserMiniPreviewProps {
  liveState: LiveBrowserState;
  visible: boolean;
  onExpandInteractive: () => void;
  onClose: () => void;
}

export const BuiltinBrowserMiniPreview: React.FC<BuiltinBrowserMiniPreviewProps> = ({
  liveState,
  visible,
  onExpandInteractive,
  onClose,
}) => {
  if (!visible) return null;

  return (
    <div className="mb-2.5 overflow-hidden rounded-2xl border border-[#dcd8ce] bg-white shadow-[0_10px_30px_rgba(24,24,27,0.08)]">
      {/* Mini Browser Window Titlebar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#efede7] bg-[#faf9f6] px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#e5e2da]" />
            <span className="h-2 w-2 rounded-full bg-[#e5e2da]" />
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              liveState.busy
                ? 'bg-[#18181b] text-[#e6c998]'
                : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500/20'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                liveState.busy ? 'animate-ping bg-emerald-400' : 'bg-emerald-500'
              }`}
            />
            <span>{liveState.busy ? 'LIVE 工作中' : '内置浏览器'}</span>
          </span>
          <span className="truncate font-mono text-[10.5px] text-[#71717a]">
            {formatCompactHost(liveState.url)}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onExpandInteractive}
            title="展开完整内置浏览器（支持直接点击、滚动、扫码登录与一键拆 DNA）"
            className="flex h-6 items-center gap-1 rounded-full border border-[#e3e0d8] bg-white px-2 text-[10.5px] font-medium text-[#18181b] transition-colors hover:border-[#18181b]"
          >
            <Maximize2 className="h-2.5 w-2.5" />
            <span>展开交互</span>
          </button>
          {!liveState.busy && (
            <button
              type="button"
              onClick={onClose}
              aria-label="收起预览"
              className="flex h-6 w-6 items-center justify-center rounded-full text-[#71717a] hover:bg-[#efede7] hover:text-[#18181b]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Live Streaming Viewport (16:10 Mini Screen) */}
      <div
        onClick={onExpandInteractive}
        title="点击展开完整内置浏览器进行操作"
        className="group relative aspect-[16/9] max-h-[164px] w-full cursor-pointer overflow-hidden bg-[#f3f2ee]"
      >
        {liveState.frameDataUrl ? (
          <img
            src={liveState.frameDataUrl}
            alt="内置浏览器实时画面"
            className="h-full w-full object-cover object-top transition-opacity duration-150"
          />
        ) : (
          <div className="atelier-developing-surface flex h-full w-full flex-col items-center justify-center text-[#71717a]">
            <Globe className="h-5 w-5 animate-pulse text-[#9a7748]" />
            <span className="mt-1.5 text-[11px]">正在渲染实时网页画面...</span>
          </div>
        )}

        {/* Scanning Light Beam While Busy */}
        {liveState.busy && <div className="atelier-scan-beam" />}

        {/* Live Animated Agent Cursor Overlay */}
        {liveState.cursor && (
          <div
            style={{
              left: `${Math.round(liveState.cursor.nx * 100)}%`,
              top: `${Math.round(liveState.cursor.ny * 100)}%`,
            }}
            className="pointer-events-none absolute z-20 -translate-x-1 -translate-y-1 transition-all duration-300 ease-out"
          >
            <div className="relative flex items-center">
              <span className="absolute -left-1.5 -top-1.5 h-5 w-5 animate-ping rounded-full bg-[#9a7748]/40" />
              <MousePointer2 className="h-4 w-4 fill-[#18181b] text-white drop-shadow-md" />
              {liveState.cursor.label && (
                <span className="ml-1 whitespace-nowrap rounded-full bg-[#18181b]/90 px-2 py-0.5 text-[9.5px] font-medium text-[#e6c998] shadow-sm">
                  {liveState.cursor.label}
                </span>
              )}
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all group-hover:bg-black/15 group-hover:opacity-100">
          <span className="rounded-full bg-white/95 px-3 py-1 text-[11px] font-semibold text-[#18181b] shadow-md">
            点击展开内置浏览器自由操作
          </span>
        </div>
      </div>

      {/* Bottom Live Action Status Bar */}
      <div className="flex items-center justify-between gap-2 border-t border-[#efede7] bg-[#faf9f6] px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {liveState.busy ? (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#9a7748]" />
          ) : (
            <Globe className="h-3 w-3 shrink-0 text-emerald-600" />
          )}
          <span className="truncate text-[11px] font-medium text-[#3f3f46]">
            {liveState.statusText}
          </span>
        </div>
        <span className="shrink-0 text-[9.5px] text-[#9c9ca6]">Win/Mac 内置核</span>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2) Full Interactive Cross-Platform Built-In Browser Modal
 * ============================================================================ */

interface BuiltinBrowserModalProps {
  open: boolean;
  onClose: () => void;
  liveState: LiveBrowserState;
  onNavigate: (url: string) => Promise<void>;
  onInteract: (payload: {
    type: 'click' | 'wheel' | 'type' | 'key' | 'back' | 'forward' | 'reload';
    nx?: number;
    ny?: number;
    deltaX?: number;
    deltaY?: number;
    text?: string;
    key?: string;
  }) => Promise<void>;
  onExtractCurrentPageBrandDna: () => void;
  onUseCurrentFrameAsUnderlay: (frameUrl: string) => void;
}

export const BuiltinBrowserModal: React.FC<BuiltinBrowserModalProps> = ({
  open,
  onClose,
  liveState,
  onNavigate,
  onInteract,
  onExtractCurrentPageBrandDna,
  onUseCurrentFrameAsUnderlay,
}) => {
  const [addressInput, setAddressInput] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [clickRipple, setClickRipple] = useState<{ nx: number; ny: number } | null>(null);
  const lastWheelAtRef = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (liveState.url && liveState.url !== 'about:blank') {
      setAddressInput(liveState.url);
    }
  }, [liveState.url]);

  useEffect(() => {
    if (open && (!liveState.url || liveState.url === 'about:blank')) {
      void onNavigate('https://cn.bing.com/images/search?q=Songmont+山下有松+电商KV海报');
    }
  }, [open, liveState.url, onNavigate]);

  if (!open) return null;

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setClickRipple({ nx, ny });
    window.setTimeout(() => setClickRipple(null), 450);
    void onInteract({ type: 'click', nx, ny });
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const now = Date.now();
    if (now - lastWheelAtRef.current < 130) return;
    lastWheelAtRef.current = now;
    const rect = stageRef.current?.getBoundingClientRect();
    const nx = rect ? (e.clientX - rect.left) / Math.max(1, rect.width) : 0.5;
    const ny = rect ? (e.clientY - rect.top) / Math.max(1, rect.height) : 0.5;
    void onInteract({
      type: 'wheel',
      nx,
      ny,
      deltaX: Math.round(e.deltaX),
      deltaY: Math.round(e.deltaY || 280),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div className="flex h-[88vh] w-full max-w-[1180px] flex-col overflow-hidden rounded-3xl border border-[#e3e0d8] bg-white shadow-[0_28px_90px_rgba(0,0,0,0.22)]">
        {/* Top Browser Chrome Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eceae4] bg-[#faf9f6] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#18181b] text-white">
              <Globe className="h-3.5 w-3.5 text-[#e6c998]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold text-[#18181b]">
                  Lumina 内置跨平台浏览器
                </span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-500/20">
                  Windows / macOS 免配置通用 · 登录态自动持久化
                </span>
              </div>
            </div>
          </div>

          {/* 1-Click Studio Extraction Actions */}
          <div className="flex items-center gap-2">
            {liveState.frameDataUrl && (
              <button
                type="button"
                onClick={() => {
                  if (liveState.frameDataUrl) {
                    onUseCurrentFrameAsUnderlay(liveState.frameDataUrl);
                    onClose();
                  }
                }}
                className="flex h-8 items-center gap-1.5 rounded-full border border-[#e3e0d8] bg-white px-3 text-[11.5px] font-medium text-[#18181b] hover:border-[#18181b]"
              >
                <Pin className="h-3.5 w-3.5 text-[#9a7748]" />
                <span>截取当前画面设为垫图</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onExtractCurrentPageBrandDna();
              }}
              className="flex h-8 items-center gap-1.5 rounded-full bg-[#18181b] px-3.5 text-[11.5px] font-semibold text-white shadow-xs hover:bg-[#27272a]"
            >
              <Dna className="h-3.5 w-3.5 text-[#e6c998]" />
              <span>拆解当前画面生成品牌 DNA</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#71717a] hover:bg-[#efede7] hover:text-[#18181b]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Address Bar & Quick Site Bookmarks */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#eceae4] bg-white px-4 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void onInteract({ type: 'back' })}
              className="flex h-7.5 w-7.5 items-center justify-center rounded-full border border-[#e5e2da] text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
              title="后退"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void onInteract({ type: 'forward' })}
              className="flex h-7.5 w-7.5 items-center justify-center rounded-full border border-[#e5e2da] text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
              title="前进"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void onInteract({ type: 'reload' })}
              className="flex h-7.5 w-7.5 items-center justify-center rounded-full border border-[#e5e2da] text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
              title="刷新"
            >
              <RotateCw className={`h-3.5 w-3.5 ${liveState.busy ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onNavigate(addressInput);
            }}
            className="flex min-w-[260px] flex-1 items-center gap-2 rounded-full border border-[#dcd8ce] bg-[#faf9f6] px-3.5 py-1 focus-within:border-[#18181b] focus-within:bg-white"
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="输入淘宝/天猫/小红书/品牌官网链接，或输入搜索词回车访问..."
              className="h-6 w-full bg-transparent text-[12px] text-[#18181b] outline-none"
            />
            <button
              type="submit"
              className="shrink-0 rounded-full bg-[#18181b] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#27272a]"
            >
              前往
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1">
            {QUICK_SITES.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setAddressInput(s.url);
                  void onNavigate(s.url);
                }}
                className="rounded-full border border-[#e5e2da] bg-[#faf9f6] px-2.5 py-1 text-[11px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Remote Browser Canvas Stage */}
        <div className="atelier-canvas-dotgrid relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3">
          <div
            ref={stageRef}
            onClick={handleStageClick}
            onWheel={handleStageWheel}
            className="relative aspect-[16/10] max-h-full max-w-full cursor-pointer overflow-hidden rounded-2xl border border-[#dedad0] bg-white shadow-[0_16px_50px_rgba(0,0,0,0.12)]"
          >
            {liveState.frameDataUrl ? (
              <img
                src={liveState.frameDataUrl}
                alt={liveState.title}
                draggable={false}
                className="h-full w-full select-none object-contain"
              />
            ) : (
              <div className="flex h-[520px] w-[832px] flex-col items-center justify-center text-[#71717a]">
                <Loader2 className="h-6 w-6 animate-spin text-[#9a7748]" />
                <span className="mt-2 text-[12.5px]">正在启动内置浏览器并加载页面...</span>
              </div>
            )}

            {clickRipple && (
              <span
                style={{
                  left: `${Math.round(clickRipple.nx * 100)}%`,
                  top: `${Math.round(clickRipple.ny * 100)}%`,
                }}
                className="pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full border-2 border-[#9a7748] bg-[#9a7748]/25"
              />
            )}
          </div>
        </div>

        {/* Footer Text Input Helper (For typing into search inputs inside remote pages) & Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eceae4] bg-[#faf9f6] px-4 py-2 text-[11.5px] text-[#52525b]">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            <span className="truncate">{liveState.statusText}</span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!typeInput.trim()) return;
              void onInteract({ type: 'type', text: typeInput }).then(() =>
                onInteract({ type: 'key', key: 'Enter' }),
              );
              setTypeInput('');
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={typeInput}
              onChange={(e) => setTypeInput(e.target.value)}
              placeholder="点击网页输入框后，可在此输入文字回车发送..."
              className="h-7 w-64 rounded-full border border-[#dcd8ce] bg-white px-3 text-[11px] text-[#18181b] outline-none focus:border-[#18181b]"
            />
            <button
              type="submit"
              className="h-7 rounded-full border border-[#e3e0d8] bg-white px-2.5 text-[11px] font-medium text-[#18181b] hover:border-[#18181b]"
            >
              发送输入
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
