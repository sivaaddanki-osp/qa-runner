'use client';

import { useEffect, useState } from 'react';
import type { RunOptions } from '@/types/qa-runner';
import TestFilePickerDialog, { fileBasename } from './TestFilePickerDialog';
import { useToast } from './ToastProvider';

interface Props {
  onStart: (filePath: string, options: RunOptions) => void;
  onStop: () => void;
  status: 'idle' | 'running' | 'done' | 'error';
  watchMode: boolean;
  onWatchToggle: (v: boolean) => void;
  collapsed?: boolean;
  onCollapse?: () => void;
}

const DEFAULT_OPTIONS: RunOptions = {
  engine: 'playwright',
  devices: 'desktop',
  headless: true,
  disableCors: true,
  visual: false,
  heal: true,
  watch: false,
  env: '.env',
};

export default function RunPanel({
  onStart,
  onStop,
  status,
  watchMode,
  onWatchToggle,
  collapsed = false,
  onCollapse,
}: Props) {
  const toast = useToast();
  const [files, setFiles] = useState<string[]>([]);
  const [filePath, setFilePath] = useState('qa.md');
  const [options, setOptions] = useState<RunOptions>(DEFAULT_OPTIONS);
  const [showPicker, setShowPicker] = useState(false);

  useEffect(() => {
    fetch('/api/files')
      .then((r) => r.json())
      .then((d: { files: string[] }) => {
        setFiles(d.files ?? []);
        if (d.files?.length > 0 && !d.files.includes(filePath)) {
          setFilePath(d.files[0]);
        } else if (!d.files || d.files.length === 0) {
          toast.info('No test files found', 'No .qa.md files in this folder. Create or record one to get started.');
        }
      })
      .catch(() => {
        toast.error('Could not load test files', 'The local server could not list .qa.md files in this folder.');
      });
    // Run once on mount; toast identity is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const running = status === 'running';

  function toggle(key: keyof RunOptions, value: boolean | string) {
    setOptions((o) => ({ ...o, [key]: value }));
  }

  return (
    <>
      <div className="card-key overflow-hidden">
        {/* Header — always visible, clickable to collapse */}
        <button
          onClick={onCollapse}
          className="w-full flex items-center justify-between px-4 py-3 hover:bg-surface-2/40 transition-colors group"
        >
          <span className="text-label font-serif font-semibold text-fg tracking-tight">Configuration</span>
          <span
            className={`text-fg-subtle text-[10px] transition-transform duration-200 ease-out ${
              collapsed ? '-rotate-90' : ''
            }`}
          >
            ▾
          </span>
        </button>

        {/* Body — animates open/close via CSS grid */}
        <div
          className={`grid transition-[grid-template-rows] duration-200 ease-out ${
            collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'
          }`}
        >
          <div className="overflow-hidden min-h-0">
            <div className="px-4 pb-4 pt-1 space-y-4 border-t border-border/50">
              {/* Test file picker */}
              <div>
                <label className="block text-xs text-fg-subtle font-medium mb-1.5 uppercase tracking-wide">
                  Test file
                </label>
                <button
                  onClick={() => !running && setShowPicker(true)}
                  disabled={running}
                  className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded-lg px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-surface-3 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="font-medium truncate">{fileBasename(filePath)}</span>
                  <span className="text-fg-subtle text-xs shrink-0">browse ↗</span>
                </button>
                {filePath.includes('/') && (
                  <p className="text-[10px] text-fg-subtle mt-1 font-mono truncate">{filePath}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-fg-subtle font-medium mb-1.5 uppercase tracking-wide">
                    Devices
                  </label>
                  <select
                    className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 transition-all"
                    value={options.devices}
                    onChange={(e) => toggle('devices', e.target.value)}
                    disabled={running}
                  >
                    {['desktop', 'mobile', 'tablet', 'all'].map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-fg-subtle font-medium mb-1.5 uppercase tracking-wide">
                    Env file
                  </label>
                  <input
                    type="text"
                    className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 font-mono transition-all"
                    value={options.env ?? ''}
                    onChange={(e) => toggle('env', e.target.value)}
                    placeholder=".env"
                    disabled={running}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                {(
                  [
                    { key: 'heal', label: 'Self-healing', hint: 'auto-fix selectors' },
                    { key: 'disableCors', label: 'Disable CORS', hint: 'for local dev' },
                    { key: 'visual', label: 'Visual mode', hint: 'screenshot analysis' },
                    { key: 'headless', label: 'Headless browser', hint: 'no window' },
                  ] as { key: keyof RunOptions; label: string; hint: string }[]
                ).map(({ key, label, hint }) => (
                  <label key={key} className="flex items-center gap-2.5 cursor-pointer group py-0.5">
                    <input
                      type="checkbox"
                      className="w-3.5 h-3.5 rounded accent-accent"
                      checked={!!options[key]}
                      onChange={(e) => toggle(key, e.target.checked)}
                      disabled={running}
                    />
                    <span className="text-sm text-fg-muted group-hover:text-fg transition-colors">{label}</span>
                    <span className="text-[10px] text-fg-subtle ml-auto">{hint}</span>
                  </label>
                ))}
              </div>

              <div className="flex items-center gap-2.5 pt-1 border-t border-border/50">
                <label className="flex items-center gap-2.5 cursor-pointer group flex-1">
                  <input
                    type="checkbox"
                    className="w-3.5 h-3.5 rounded accent-accent"
                    checked={watchMode}
                    onChange={(e) => onWatchToggle(e.target.checked)}
                    disabled={running}
                  />
                  <span className="text-sm text-fg-muted group-hover:text-fg transition-colors">Watch mode</span>
                </label>
                {watchMode && running && (
                  <span className="flex items-center gap-1 text-xs text-accent">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent animate-ping" />
                    watching
                  </span>
                )}
              </div>

              <div>
                {!running ? (
                  <button
                    onClick={() => onStart(filePath, { ...options, watch: watchMode })}
                    className="w-full py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold text-sm transition-all active:scale-[0.98] shadow-subtle hover:shadow-card"
                  >
                    ▶ Run Tests
                  </button>
                ) : (
                  <button
                    onClick={onStop}
                    className="w-full py-2.5 rounded-lg bg-danger hover:bg-danger/85 text-white font-semibold text-sm transition-all active:scale-[0.98]"
                  >
                    ■ Stop
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {showPicker && (
        <TestFilePickerDialog
          files={files.length > 0 ? files : ['qa.md']}
          currentFile={filePath}
          onSelect={setFilePath}
          onClose={() => setShowPicker(false)}
        />
      )}
    </>
  );
}
