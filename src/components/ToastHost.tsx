import React from 'react';
import { X } from 'lucide-react';
import type { ToastItem } from '../types';

interface ToastHostProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastHost: React.FC<ToastHostProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[80] flex -translate-x-1/2 flex-col items-center gap-2 px-4 sm:left-5 sm:translate-x-0 sm:items-start">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto flex items-center gap-3 rounded-xl border px-4 py-2.5 text-sm shadow-lg backdrop-blur-xl cove-transition ${
            t.tone === 'error'
              ? 'border-rose-300 bg-rose-950/92 text-rose-50 dark:border-rose-400/40'
              : 'border-slate-700/70 bg-slate-900/92 text-slate-50 dark:border-cyan-400/25 dark:bg-[#071934]/95 dark:text-sky-50'
          }`}
        >
          <span>{t.message}</span>
          {t.actionLabel && t.onAction && (
            <button
              type="button"
              onClick={() => {
                t.onAction?.();
                onDismiss(t.id);
              }}
              className="font-semibold text-teal-300 hover:text-teal-200 whitespace-nowrap shrink-0"
            >
              {t.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
