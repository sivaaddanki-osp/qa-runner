'use client';

import { useEffect, useState } from 'react';
import type { RunOptions } from '@/types/qa-runner';

interface Props {
  onStart: (filePath: string, options: RunOptions) => void;
  onStop: () => void;
  status: 'idle' | 'running' | 'done' | 'error';
  watchMode: boolean;
  onWatchToggle: (v: boolean) => void;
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

export default function RunPanel({ onStart, onStop, status, watchMode, onWatchToggle }: Props) {
  const [files, setFiles] = useState<string[]>([]);
  const [filePath, setFilePath] = useState('qa.md');
  const [options, setOptions] = useState<RunOptions>(DEFAULT_OPTIONS);

  useEffect(() => {
    fetch('/api/files')
      .then((r) => r.json())
      .then((d: { files: string[] }) => {
        setFiles(d.files ?? []);
        if (d.files?.length > 0 && !d.files.includes(filePath)) {
          setFilePath(d.files[0]);
        }
      })
      .catch(() => {});
  }, []);

  const running = status === 'running';

  function toggle(key: keyof RunOptions, value: boolean | string) {
    setOptions((o) => ({ ...o, [key]: value }));
  }

  return (
    <div className="bg-surface border border-border rounded-xl p-4 space-y-4 shadow-subtle">
      <div className="flex items-center gap-2 pb-2 border-b border-border/50">
        <h2 className="text-sm font-serif font-semibold text-fg tracking-tight">Configuration</h2>
      </div>

      <div>
        <label className="block text-xs text-fg-subtle font-medium mb-1.5 uppercase tracking-wide">Test file</label>
        <select
          className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 transition-all"
          value={filePath}
          onChange={(e) => setFilePath(e.target.value)}
          disabled={running}
        >
          {files.length === 0 && <option value="qa.md">qa.md</option>}
          {files.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs text-fg-subtle font-medium mb-1.5 uppercase tracking-wide">Devices</label>
          <select
            className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 transition-all"
            value={options.devices}
            onChange={(e) => toggle('devices', e.target.value)}
            disabled={running}
          >
            {['desktop', 'mobile', 'tablet', 'all'].map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-fg-subtle font-medium mb-1.5 uppercase tracking-wide">Env file</label>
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
            { key: 'heal', label: 'Self-healing', hint: 'ask before fixing' },
            { key: 'disableCors', label: 'Disable CORS', hint: 'for local dev' },
            { key: 'visual', label: 'Visual mode', hint: 'screenshot analysis' },
            { key: 'headless', label: 'Headless browser', hint: 'no window' },
          ] as { key: keyof RunOptions; label: string; hint: string }[]
        ).map(({ key, label, hint }) => (
          <label key={key} className="flex items-center gap-2.5 cursor-pointer group py-0.5">
            <input
              type="checkbox"
              className="w-3.5 h-3.5 rounded accent-violet-500"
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
            className="w-3.5 h-3.5 rounded accent-violet-500"
            checked={watchMode}
            onChange={(e) => onWatchToggle(e.target.checked)}
            disabled={running}
          />
          <span className="text-sm text-fg-muted group-hover:text-fg transition-colors">Watch mode</span>
        </label>
        {watchMode && running && (
          <span className="flex items-center gap-1 text-xs text-accent">
            <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-ping" />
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
            className="w-full py-2.5 rounded-lg bg-red-700 hover:bg-red-600 text-white font-semibold text-sm transition-all active:scale-[0.98]"
          >
            ■ Stop
          </button>
        )}
      </div>
    </div>
  );
}
