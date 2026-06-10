'use client';

interface Props {
  original: string;
  healed: string;
  explanation: string;
  onApprove: () => void;
  onReject: () => void;
}

export default function SelfHealDiff({ original, healed, explanation, onApprove, onReject }: Props) {
  return (
    <div className="mt-3 rounded-[10px] border border-warning/40 bg-warning-soft/40 overflow-hidden animate-slide-up">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-warning-soft/70 border-b border-warning/30">
        <div className="w-6 h-6 rounded-md bg-warning-soft flex items-center justify-center text-sm">
          <span className="text-warning">⚡</span>
        </div>
        <span className="text-warning text-sm font-serif font-semibold tracking-tight">Healed — apply to file?</span>
      </div>
      <div className="p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
          <div className="rounded-lg bg-danger-soft border border-danger/30 p-3">
            <div className="text-danger text-micro mb-1.5 font-sans font-semibold uppercase tracking-wider">Original</div>
            <code className="text-danger line-through break-words">{original}</code>
          </div>
          <div className="rounded-lg bg-success-soft border border-success/30 p-3">
            <div className="text-success text-micro mb-1.5 font-sans font-semibold uppercase tracking-wider">Applied fix</div>
            <code className="text-success break-words">{healed}</code>
          </div>
        </div>
        {explanation && (
          <p className="text-fg-muted text-xs leading-relaxed">{explanation}</p>
        )}
        <div className="flex gap-2 pt-1">
          <button
            onClick={onApprove}
            className="px-4 py-1.5 rounded-lg bg-success hover:bg-success/85 text-white text-xs font-semibold transition-colors"
          >
            Save to file
          </button>
          <button
            onClick={onReject}
            className="px-4 py-1.5 rounded-lg border border-border-strong text-fg-muted hover:text-fg text-xs font-medium transition-colors"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
