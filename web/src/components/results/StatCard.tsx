'use client';

import { useCountUp } from '@/hooks/useCountUp';

interface StatCardProps {
  label: string;
  value: number;
  suffix?: string;
  tone?: 'neutral' | 'success' | 'danger' | 'warning' | 'accent';
  hint?: string;
}

const TONE_CLASS: Record<NonNullable<StatCardProps['tone']>, string> = {
  neutral: 'text-fg',
  success: 'text-success',
  danger: 'text-danger',
  warning: 'text-warning',
  accent: 'text-accent',
};

export default function StatCard({ label, value, suffix, tone = 'neutral', hint }: StatCardProps) {
  const display = useCountUp(value);
  return (
    <div className="card-key card-hover p-4">
      <div className="text-[10px] font-semibold text-fg-subtle uppercase tracking-widest">
        {label}
      </div>
      <div className={`font-serif text-display-lg font-semibold mt-1 tabular-nums ${TONE_CLASS[tone]}`}>
        {display.toLocaleString()}
        {suffix && (
          <span className="font-sans text-sm font-normal text-fg-subtle ml-1">{suffix}</span>
        )}
      </div>
      {hint && <div className="text-[11px] text-fg-subtle mt-1">{hint}</div>}
    </div>
  );
}
