'use client';

import { useState } from 'react';

export default function SettingsPage() {
  const [apiKey, setApiKey] = useState('');
  const [saved, setSaved] = useState(false);

  async function handleSave() {
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ANTHROPIC_API_KEY: apiKey }),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-fg">Settings</h1>
        <p className="text-sm text-fg-subtle mt-1">
          Configure your QA runner. Changes are saved to <code className="text-accent">web/.env.local</code>.
        </p>
      </div>

      <div className="bg-surface border border-border rounded-lg p-5 space-y-5">
        <div>
          <label className="block text-sm font-medium text-fg-muted mb-1">Anthropic API Key</label>
          <p className="text-xs text-fg-subtle mb-2">
            Optional. If set, the runner uses the Anthropic SDK directly (faster). Without it, the Claude Code CLI is used instead.
          </p>
          <input
            type="password"
            className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-2 focus:outline-none focus:border-accent font-mono"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-ant-..."
          />
        </div>

        <div className="pt-1">
          <button
            onClick={handleSave}
            className={`px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
              saved
                ? 'bg-green-800 text-green-300'
                : 'bg-accent hover:bg-accent-hover text-white'
            }`}
          >
            {saved ? '✓ Saved' : 'Save Settings'}
          </button>
        </div>
      </div>

      <div className="bg-surface border border-border rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-medium text-fg-muted">About</h2>
        <div className="text-xs text-fg-subtle space-y-1">
          <p>Write tests in plain English Markdown (<code className="text-accent">.qa.md</code>).</p>
          <p>Claude evaluates assertions using the page&apos;s accessibility tree — no selectors needed.</p>
          <p>When a step fails, the self-healer suggests a corrected version.</p>
        </div>
      </div>
    </div>
  );
}
