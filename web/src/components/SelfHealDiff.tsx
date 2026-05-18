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
    <div className="mt-3 rounded-xl border border-amber-700/40 bg-amber-950/20 overflow-hidden animate-slide-up">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-amber-950/30 border-b border-amber-700/30">
        <div className="w-6 h-6 rounded-md bg-amber-900/40 flex items-center justify-center text-sm">
          <span className="text-amber-400">⚡</span>
        </div>
        <span className="text-amber-400 text-sm font-serif font-semibold tracking-tight">Healed — apply to file?</span>
      </div>
      <div className="p-4 space-y-3">
        <div className="grid grid-cols-2 gap-3 font-mono text-xs">
          <div className="rounded-lg bg-red-950/40 border border-red-800/40 p-3">
            <div className="text-danger text-[10px] mb-1.5 font-sans font-semibold uppercase tracking-wider">Original</div>
            <code className="text-danger line-through break-words">{original}</code>
          </div>
          <div className="rounded-lg bg-green-950/40 border border-green-800/40 p-3">
            <div className="text-success text-[10px] mb-1.5 font-sans font-semibold uppercase tracking-wider">Applied fix</div>
            <code className="text-success break-words">{healed}</code>
          </div>
        </div>
        {explanation && (
          <p className="text-fg-muted text-xs leading-relaxed">{explanation}</p>
        )}
        <div className="flex gap-2 pt-1">
          <button
            onClick={onApprove}
            className="px-4 py-1.5 rounded-lg bg-green-700 hover:bg-green-600 text-white text-xs font-semibold transition-colors"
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
