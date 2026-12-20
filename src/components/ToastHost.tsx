import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface StudioToast {
  id: string;
  tone: ToastTone;
  title: string;
  detail?: string;
}

interface ToastHostProps {
  toasts: StudioToast[];
  onDismiss: (id: string) => void;
}

const TONE_STYLES: Record<
  ToastTone,
  { border: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    border: 'border-[#e5e7eb]',
    iconColor: 'text-[#2563eb]',
    Icon: Info,
  },
  success: {
    border: 'border-[#a7f3d0]',
    iconColor: 'text-[#059669]',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-[#fde68a]',
    iconColor: 'text-[#d97706]',
    Icon: AlertTriangle,
  },
  error: {
    border: 'border-[#fecaca]',
    iconColor: 'text-[#dc2626]',
    Icon: XCircle,
  },
};

export const ToastHost: React.FC<ToastHostProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed top-15 right-[412px] z-50 flex w-[320px] flex-col gap-2"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const cfg = TONE_STYLES[toast.tone];
        const Icon = cfg.Icon;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border bg-white/96 px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.08)] backdrop-blur-md transition-all ${cfg.border}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconColor}`} />
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold text-[#18181b]">{toast.title}</div>
              {toast.detail && (
                <div className="mt-0.5 text-[14px] leading-snug text-[#71717a] break-words">
                  {toast.detail}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="rounded-full p-0.5 text-[#64748b] hover:bg-[#f4f3ef] hover:text-[#18181b]"
              aria-label="关闭通知"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
