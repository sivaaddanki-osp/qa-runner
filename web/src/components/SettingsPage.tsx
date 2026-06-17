'use client';

import { useState } from 'react';
import { CircleCheckIcon } from './icons';
import { useToast } from './ToastProvider';

export default function SettingsPage() {
  const toast = useToast();
  const [apiKey, setApiKey] = useState('');
  const [saved, setSaved] = useState(false);

  async function handleSave() {
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ANTHROPIC_API_KEY: apiKey }),
      });
      if (!res.ok) {
        const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
        toast.error('Could not save settings', msg ?? `HTTP ${res.status}`);
        return;
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      toast.success('Settings saved', 'Your API key was saved to ~/.qa-runner/config.json.');
    } catch (err) {
      toast.error('Could not save settings', String(err));
    }
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-lg px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-serif font-semibold text-fg tracking-tight">Settings</h1>
        <p className="text-sm text-fg-subtle mt-2 leading-relaxed">
          Configure your QA runner instance. Changes persist to <code className="text-accent font-mono text-xs">~/.qa-runner/config.json</code>.
        </p>
      </div>

      <div className="bg-surface border border-border rounded-xl p-5 space-y-5 shadow-subtle">
        <div>
          <label className="block text-xs font-semibold text-fg-muted uppercase tracking-wider mb-1.5">Anthropic API Key</label>
          <p className="text-sm text-fg-subtle mb-2.5 leading-relaxed">
            Optional. If set, the runner uses the Anthropic SDK directly (faster). Without it, the Claude Code CLI is used as a fallback.
          </p>
          <input
            type="password"
            className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded-lg px-3 py-2.5 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 font-mono transition-all"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-ant-..."
          />
        </div>

        <div className="pt-1">
          <button
            onClick={handleSave}
            className={`px-5 py-2.5 rounded-lg text-sm font-semibold transition-all active:scale-[0.98] ${
              saved
                ? 'bg-success text-white'
                : 'bg-accent hover:bg-accent-hover text-white shadow-subtle hover:shadow-card'
            }`}
          >
            {saved ? <><CircleCheckIcon /> Saved</> : 'Save Settings'}
          </button>
        </div>
      </div>

      <div className="bg-surface border border-border rounded-xl p-5 space-y-3 shadow-subtle">
        <h2 className="text-sm font-serif font-semibold text-fg tracking-tight">About qa-runner</h2>
        <div className="text-sm text-fg-subtle space-y-2 leading-relaxed">
          <p>Write tests in plain English Markdown (<code className="text-accent font-mono">.qa.md</code>).</p>
          <p>Claude evaluates assertions using the page&apos;s accessibility tree — no selectors needed.</p>
          <p>When a step fails, the self-healer proposes a fix and asks for your permission before applying it.</p>
        </div>
      </div>
      </div>
    </div>
  );
}
