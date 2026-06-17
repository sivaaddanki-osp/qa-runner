'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CircleCheckIcon, CircleXIcon, CircleMinusIcon, CircleDotIcon } from './icons';

export type ToastVariant = 'error' | 'warning' | 'success' | 'info';

export interface Toast {
  id: number;
  variant: ToastVariant;
  title: string;
  message?: string;
}

interface ToastContextValue {
  push: (variant: ToastVariant, title: string, message?: string) => number;
  dismiss: (id: number) => void;
  error: (title: string, message?: string) => number;
  warning: (title: string, message?: string) => number;
  success: (title: string, message?: string) => number;
  info: (title: string, message?: string) => number;
}

const ToastContext = createContext<ToastContextValue | null>(null);

// How long each variant lingers before auto-dismissing. Errors stay longest so a
// failure is never missed; all toasts are manually dismissible regardless.
const AUTO_DISMISS_MS: Record<ToastVariant, number> = {
  success: 4000,
  info: 5000,
  warning: 7000,
  error: 12000,
};

// Cap the visible stack so a burst of failures (e.g. a poll loop) cannot bury the UI.
const MAX_TOASTS = 4;

const VARIANT_STYLES: Record<ToastVariant, { wrap: string; icon: ReactNode; live: 'assertive' | 'polite' }> = {
  error: {
    wrap: 'border-danger/40 bg-danger-soft text-danger',
    icon: <CircleXIcon />,
    live: 'assertive',
  },
  warning: {
    wrap: 'border-warning/40 bg-warning-soft text-warning',
    icon: <CircleMinusIcon />,
    live: 'assertive',
  },
  success: {
    wrap: 'border-success/40 bg-success-soft text-success',
    icon: <CircleCheckIcon />,
    live: 'polite',
  },
  info: {
    wrap: 'border-accent/40 bg-accent-soft text-accent',
    icon: <CircleDotIcon />,
    live: 'polite',
  },
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (variant: ToastVariant, title: string, message?: string): number => {
      const id = nextId.current;
      nextId.current += 1;
      setToasts((prev) => [...prev, { id, variant, title, message }].slice(-MAX_TOASTS));
      const timer = setTimeout(() => dismiss(id), AUTO_DISMISS_MS[variant]);
      timers.current.set(id, timer);
      return id;
    },
    [dismiss],
  );

  const error = useCallback((t: string, m?: string) => push('error', t, m), [push]);
  const warning = useCallback((t: string, m?: string) => push('warning', t, m), [push]);
  const success = useCallback((t: string, m?: string) => push('success', t, m), [push]);
  const info = useCallback((t: string, m?: string) => push('info', t, m), [push]);

  // Stable identity so consumers can use the toast API inside useCallback/useEffect
  // without re-creating those hooks on every render.
  const value = useMemo<ToastContextValue>(
    () => ({ push, dismiss, error, warning, success, info }),
    [push, dismiss, error, warning, success, info],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2.5 w-[min(92vw,24rem)] pointer-events-none"
        role="region"
        aria-label="Notifications"
      >
        {toasts.map((t) => {
          const style = VARIANT_STYLES[t.variant];
          return (
            <div
              key={t.id}
              role={t.variant === 'error' || t.variant === 'warning' ? 'alert' : 'status'}
              aria-live={style.live}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border ${style.wrap} p-3.5 shadow-pop animate-slide-up`}
            >
              <span className="text-base leading-none mt-0.5">{style.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold break-words">{t.title}</p>
                {t.message ? (
                  <p className="text-xs mt-0.5 opacity-90 break-words font-mono leading-relaxed">
                    {t.message}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
                className="text-current opacity-60 hover:opacity-100 transition-opacity text-base leading-none -mr-0.5 -mt-0.5 p-0.5"
              >
                <CircleXIcon />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
