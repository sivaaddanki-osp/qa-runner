'use client';

import type { A11yIssue } from '@/types/qa-runner';

const IMPACT_CLASS: Record<string, string> = {
  critical: 'bg-danger-soft text-danger border-danger/40',
  serious: 'bg-warning-soft text-warning border-warning/40',
  moderate: 'bg-accent-soft text-accent border-accent/40',
  minor: 'bg-surface-2 text-fg-muted border-border',
};

export default function A11ySection({ issues }: { issues: A11yIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="section-header">
        Accessibility
        <span className="chip">{issues.length}</span>
      </h2>
      <div className="space-y-2.5">
        {issues.map((issue, i) => (
          <div
            key={`${issue.id}-${i}`}
            className="card p-3.5 space-y-2 animate-slide-up motion-reduce:animate-none"
            style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`chip border ${IMPACT_CLASS[issue.impact] ?? IMPACT_CLASS.minor}`}>
                {issue.impact}
              </span>
              <span className="text-xs font-semibold text-fg font-mono">{issue.id}</span>
            </div>
            <p className="text-xs text-fg-muted leading-relaxed">{issue.description}</p>
            {issue.nodes.map((node, j) => (
              <code
                key={j}
                className="block text-[10px] font-mono text-success bg-app rounded px-2 py-1 overflow-x-auto whitespace-nowrap"
              >
                {node}
              </code>
            ))}
            <a
              href={issue.helpUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-[11px] text-accent hover:underline"
            >
              Learn more →
            </a>
          </div>
        ))}
      </div>
    </section>
  );
}
