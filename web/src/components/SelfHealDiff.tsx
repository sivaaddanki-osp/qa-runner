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
    <div className="mt-3 rounded-lg border border-amber-700/50 bg-amber-950/30 p-4 space-y-3">
      <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold">
        <span>⚡</span>
        <span>Self-heal suggestion</span>
      </div>
      <div className="grid grid-cols-2 gap-3 font-mono text-xs">
        <div className="rounded bg-red-950/60 border border-red-800/50 p-3">
          <div className="text-danger text-[10px] mb-1.5 font-sans font-semibold uppercase tracking-wide">Original</div>
          <code className="text-danger line-through">{original}</code>
        </div>
        <div className="rounded bg-green-950/60 border border-green-800/50 p-3">
          <div className="text-success text-[10px] mb-1.5 font-sans font-semibold uppercase tracking-wide">Suggested</div>
          <code className="text-success">{healed}</code>
        </div>
      </div>
      {explanation && (
        <p className="text-fg-muted text-xs">{explanation}</p>
      )}
      <div className="flex gap-2">
        <button
          onClick={onApprove}
          className="px-3 py-1.5 rounded bg-green-700 hover:bg-green-600 text-white text-xs font-medium transition-colors"
        >
          Apply fix
        </button>
        <button
          onClick={onReject}
          className="px-3 py-1.5 rounded bg-surface-3 hover:bg-surface-3 text-fg-muted text-xs font-medium transition-colors"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
