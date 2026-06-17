'use client';

import { useState, useEffect, useCallback } from 'react';
import { useToast } from './ToastProvider';

// ── lightweight .qa.md parser (frontend-only) ─────────────────────────────────

interface ParsedStep {
  raw: string;
  type: string;
}

interface ParsedTest {
  name: string;
  priority: string;
  tags: string[];
  devices: string[];
  dependsOn?: string;
  steps: ParsedStep[];
}

interface ParsedSuite {
  name: string;
  baseUrl?: string;
  tags: string[];
  description?: string;
  tests: ParsedTest[];
}

const STEP_TYPE_RE =
  /^(navigate|click|fill|type|enter|assert|check|verify|screenshot|wait|hover|scroll|select|press)/i;

function guessStepType(raw: string): string {
  const m = raw.match(STEP_TYPE_RE);
  return m ? m[1].toLowerCase() : 'unknown';
}

function splitList(s: string): string[] {
  return s
    .replace(/[[\]]/g, '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

function parseQaMd(content: string): ParsedSuite {
  const lines = content.replace(/\r\n/g, '\n').split('\n');

  let fmEnd = 0;
  const fmLines: string[] = [];

  if (lines[0]?.trim() === '---') {
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i]?.trim() === '---') {
        fmEnd = i + 1;
        break;
      }
      fmLines.push(lines[i] ?? '');
    }
  }

  const fm: Record<string, string> = {};
  for (const line of fmLines) {
    const m = line.match(/^([\w_]+)\s*:\s*(.+)$/);
    if (m) fm[m[1]] = m[2].trim();
  }

  const suite: ParsedSuite = {
    name: fm['suite'] ?? 'Unnamed Suite',
    baseUrl: fm['base_url'],
    tags: fm['tags'] ? splitList(fm['tags']) : [],
    description: fm['description'],
    tests: [],
  };

  let i = fmEnd;
  while (i < lines.length) {
    const header = lines[i]?.match(/^##\s+Test:\s+(.+)$/);
    if (!header) {
      i += 1;
      continue;
    }

    const testName = header[1].trim();
    i += 1;

    const metaLines: string[] = [];
    const steps: ParsedStep[] = [];

    while (i < lines.length && !lines[i]?.match(/^##\s+Test:/)) {
      const l = lines[i]?.trim() ?? '';
      if (l.startsWith('- ')) {
        const raw = l.slice(2).trim();
        steps.push({ raw, type: guessStepType(raw) });
      } else if (l.match(/^\w+:\s*.+/) && steps.length === 0) {
        metaLines.push(l);
      }
      i += 1;
    }

    const meta: Record<string, string> = {};
    for (const ml of metaLines) {
      const m = ml.match(/^(\w+)\s*:\s*(.+)$/);
      if (m) meta[m[1].toLowerCase()] = m[2].trim();
    }

    suite.tests.push({
      name: testName,
      priority: meta['priority'] ?? 'medium',
      tags: meta['tags'] ? splitList(meta['tags']) : [],
      devices: meta['devices'] ? splitList(meta['devices']) : [],
      dependsOn: meta['depends_on'],
      steps,
    });
  }

  return suite;
}

// ── display helpers ───────────────────────────────────────────────────────────

const STEP_ICONS: Record<string, string> = {
  navigate: '→',
  click: '↗',
  fill: '✎',
  type: '✎',
  enter: '✎',
  assert: '✓',
  check: '✓',
  verify: '✓',
  screenshot: '⊡',
  wait: '⏱',
  hover: '⊹',
  scroll: '↕',
  select: '≡',
  press: '⌨',
  unknown: '·',
};

const PRIORITY_CHIP: Record<string, string> = {
  critical: 'bg-danger-soft text-danger',
  high: 'bg-warning-soft text-warning',
  medium: 'bg-accent-soft text-accent',
  low: 'bg-surface-3 text-fg-subtle',
};

export function fileBasename(path: string): string {
  return path.split('/').pop() ?? path;
}

function fileDirname(path: string): string {
  const parts = path.split('/');
  return parts.length > 1 ? parts.slice(0, -1).join('/') : '';
}

// ── component ─────────────────────────────────────────────────────────────────

interface Props {
  files: string[];
  currentFile: string;
  onSelect: (file: string) => void;
  onClose: () => void;
}

export default function TestFilePickerDialog({ files, currentFile, onSelect, onClose }: Props) {
  const toast = useToast();
  const [selected, setSelected] = useState(currentFile);
  const [suite, setSuite] = useState<ParsedSuite | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedTests, setExpandedTests] = useState<Set<number>>(new Set());

  const loadFile = useCallback((path: string) => {
    setLoading(true);
    setSuite(null);
    fetch(`/api/files?path=${encodeURIComponent(path)}`)
      .then((r) => r.json())
      .then((d: { content?: string }) => {
        if (d.content) {
          const parsed = parseQaMd(d.content);
          setSuite(parsed);
          setExpandedTests(new Set(parsed.tests.map((_, idx) => idx)));
        }
      })
      .catch(() => {
        toast.error('Could not load file', `Failed to read ${path}.`);
      })
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    if (selected) loadFile(selected);
  }, [selected, loadFile]);

  function toggleTest(idx: number) {
    setExpandedTests((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }

  function handleConfirm() {
    onSelect(selected);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-surface border border-border-strong rounded-xl w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div>
            <h2 className="text-base font-semibold text-fg">Choose Test File</h2>
            <p className="text-xs text-fg-subtle mt-0.5">
              {files.length} file{files.length !== 1 ? 's' : ''} found — click a test to expand its steps
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-fg-subtle hover:text-fg-muted text-lg leading-none transition-colors"
          >
            ✕
          </button>
        </div>

        {/* ── Body ───────────────────────────────────────────────────────── */}
        <div className="flex flex-1 min-h-0">
          {/* File list */}
          <div className="w-56 shrink-0 border-r border-border overflow-y-auto log-scroll py-2">
            {files.length === 0 ? (
              <p className="px-4 py-3 text-xs text-fg-subtle">No .qa.md files found</p>
            ) : (
              files.map((f) => (
                <button
                  key={f}
                  onClick={() => setSelected(f)}
                  className={`w-full text-left px-4 py-2.5 transition-colors border-l-2 ${
                    selected === f
                      ? 'bg-accent-soft border-accent'
                      : 'border-transparent hover:bg-surface-2'
                  }`}
                >
                  <div
                    className={`text-sm font-medium truncate ${
                      selected === f ? 'text-accent' : 'text-fg'
                    }`}
                  >
                    {fileBasename(f)}
                  </div>
                  {fileDirname(f) && (
                    <div className="text-[10px] text-fg-subtle truncate mt-0.5 font-mono">
                      {fileDirname(f)}/
                    </div>
                  )}
                </button>
              ))
            )}
          </div>

          {/* Preview pane */}
          <div className="flex-1 overflow-y-auto log-scroll">
            {loading && (
              <div className="flex items-center justify-center h-full">
                <span className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              </div>
            )}

            {!loading && !suite && (
              <div className="flex items-center justify-center h-full text-sm text-fg-subtle">
                Select a file to preview
              </div>
            )}

            {!loading && suite && (
              <div className="p-5 space-y-4">
                {/* Suite info */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-semibold text-fg font-serif leading-snug">
                      {suite.name}
                    </h3>
                    <span className="text-xs text-fg-subtle shrink-0 mt-0.5 tabular-nums">
                      {suite.tests.length} test{suite.tests.length !== 1 ? 's' : ''}
                    </span>
                  </div>

                  {suite.baseUrl && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase tracking-wide text-fg-subtle font-medium">
                        URL
                      </span>
                      <span className="text-xs font-mono text-fg-muted bg-surface-2 border border-border px-2 py-0.5 rounded">
                        {suite.baseUrl}
                      </span>
                    </div>
                  )}

                  {suite.description && (
                    <p className="text-xs text-fg-muted">{suite.description}</p>
                  )}

                  {suite.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {suite.tags.map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] bg-surface-3 text-fg-subtle px-2 py-0.5 rounded-full"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-t border-border/50" />

                {/* Tests */}
                <div className="space-y-2">
                  {suite.tests.map((test, idx) => (
                    <div
                      key={idx}
                      className="border border-border rounded-lg overflow-hidden"
                    >
                      {/* Test header row */}
                      <button
                        className="w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 bg-surface-2/40 hover:bg-surface-2 transition-colors"
                        onClick={() => toggleTest(idx)}
                      >
                        <span className="text-[10px] text-fg-subtle w-3 shrink-0 font-mono">
                          {expandedTests.has(idx) ? '▾' : '▸'}
                        </span>

                        <span className="text-sm font-medium text-fg flex-1 text-left truncate">
                          {test.name}
                        </span>

                        <span className="text-[10px] text-fg-subtle tabular-nums shrink-0">
                          {test.steps.length} step{test.steps.length !== 1 ? 's' : ''}
                        </span>

                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0 ${
                            PRIORITY_CHIP[test.priority] ?? PRIORITY_CHIP['medium']
                          }`}
                        >
                          {test.priority}
                        </span>

                        {test.devices.length > 0 && (
                          <span className="text-[10px] text-fg-subtle bg-surface-3 px-1.5 py-0.5 rounded-full shrink-0">
                            {test.devices.join(', ')}
                          </span>
                        )}
                      </button>

                      {/* Test body */}
                      {expandedTests.has(idx) && (
                        <div className="px-3.5 pt-2.5 pb-3 border-t border-border/40 space-y-1.5">
                          {/* Tags + depends_on */}
                          {(test.tags.length > 0 || test.dependsOn) && (
                            <div className="flex flex-wrap gap-1 mb-2">
                              {test.tags.map((t) => (
                                <span
                                  key={t}
                                  className="text-[10px] bg-accent-soft/60 text-accent px-1.5 py-0.5 rounded-full"
                                >
                                  {t}
                                </span>
                              ))}
                              {test.dependsOn && (
                                <span className="text-[10px] bg-surface-3 text-fg-subtle px-1.5 py-0.5 rounded-full">
                                  depends on: {test.dependsOn}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Steps */}
                          <div className="space-y-0.5">
                            {test.steps.map((step, si) => (
                              <div key={si} className="flex items-start gap-2 py-0.5">
                                <span className="text-fg-subtle text-xs w-4 text-center shrink-0 mt-px font-mono leading-relaxed">
                                  {STEP_ICONS[step.type] ?? '·'}
                                </span>
                                <span className="text-xs text-fg-muted leading-relaxed">
                                  {step.raw}
                                </span>
                              </div>
                            ))}
                            {test.steps.length === 0 && (
                              <p className="text-xs text-fg-subtle italic">No steps defined</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Footer ─────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-2.5 px-5 py-4 border-t border-border shrink-0">
          <span className="text-xs text-fg-subtle font-mono truncate">{selected}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-fg-muted hover:text-fg border border-border hover:border-border-strong rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              disabled={!selected}
              className="px-4 py-2 text-sm font-semibold bg-accent hover:bg-accent-hover text-accent-fg rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Use {selected ? fileBasename(selected) : '…'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
