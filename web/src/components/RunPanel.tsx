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
    <div className="bg-surface border border-border rounded-lg p-5 space-y-5">
      <div>
        <label className="block text-xs text-fg-subtle mb-1.5">Test file</label>
        <div className="flex gap-2">
          <select
            className="flex-1 bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-2 focus:outline-none focus:border-accent"
            value={filePath}
            onChange={(e) => setFilePath(e.target.value)}
            disabled={running}
          >
            {files.length === 0 && <option value="qa.md">qa.md</option>}
            {files.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs text-fg-subtle mb-1.5">Devices</label>
        <select
          className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-2 focus:outline-none focus:border-accent"
          value={options.devices}
          onChange={(e) => toggle('devices', e.target.value)}
          disabled={running}
        >
          {['desktop', 'mobile', 'tablet', 'all'].map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      <div>
        <label className="block text-xs text-fg-subtle mb-1.5">Env file</label>
        <input
          type="text"
          className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-2 focus:outline-none focus:border-accent font-mono"
          value={options.env ?? ''}
          onChange={(e) => toggle('env', e.target.value)}
          placeholder=".env"
          disabled={running}
        />
      </div>

      <div className="space-y-2">
        {(
          [
            { key: 'disableCors', label: 'Disable CORS' },
            { key: 'heal', label: 'Self-healing' },
            { key: 'visual', label: 'Visual mode (screenshots)' },
            { key: 'headless', label: 'Headless browser' },
          ] as { key: keyof RunOptions; label: string }[]
        ).map(({ key, label }) => (
          <label key={key} className="flex items-center gap-2.5 cursor-pointer group">
            <input
              type="checkbox"
              className="w-3.5 h-3.5 rounded accent-violet-500"
              checked={!!options[key]}
              onChange={(e) => toggle(key, e.target.checked)}
              disabled={running}
            />
            <span className="text-sm text-fg-muted group-hover:text-fg transition-colors">{label}</span>
          </label>
        ))}
      </div>

      <div className="flex items-center gap-2.5">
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

      <div className="pt-1">
        {!running ? (
          <button
            onClick={() => onStart(filePath, { ...options, watch: watchMode })}
            className="w-full py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold text-sm transition-colors"
          >
            ▶ Run Tests
          </button>
        ) : (
          <button
            onClick={onStop}
            className="w-full py-2.5 rounded-lg bg-red-700 hover:bg-red-600 text-white font-semibold text-sm transition-colors"
          >
            ■ Stop
          </button>
        )}
      </div>
    </div>
  );
}
