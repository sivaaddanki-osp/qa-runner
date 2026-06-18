'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleCheckIcon } from './icons';
import { useToast } from './ToastProvider';

type ProviderId = 'anthropic' | 'openai' | 'claude-code' | 'copilot';

const PROVIDERS: { id: ProviderId; label: string; blurb: string }[] = [
  { id: 'copilot', label: 'GitHub Copilot CLI (no key)', blurb: 'Recommended. Uses your existing local Copilot login — no API key. Requires the `copilot` CLI.' },
  { id: 'anthropic', label: 'Anthropic (Claude API key)', blurb: 'Calls the Anthropic SDK directly. Fastest, reports token usage.' },
  { id: 'openai', label: 'OpenAI (API key)', blurb: 'Any OpenAI-compatible endpoint — OpenAI, Azure, GitHub Models, or a local model.' },
  { id: 'claude-code', label: 'Claude Code CLI (no key)', blurb: 'Uses your existing local Claude Code login — no API key. Requires the `claude` CLI.' },
];

// Inline install + login guide shown for CLI providers (and emphasised when missing).
const CLI_GUIDES: Record<'copilot' | 'claude-code', { title: string; bin: string; docs: string; steps: { cmd: string; note: string }[] }> = {
  copilot: {
    title: 'GitHub Copilot CLI',
    bin: 'copilot',
    docs: 'https://docs.github.com/copilot/concepts/agents/about-copilot-cli',
    steps: [
      { cmd: 'npm install -g @github/copilot', note: 'Install the official Copilot CLI (one-time).' },
      { cmd: 'copilot', note: 'Launch once and sign in with your GitHub account.' },
      { cmd: 'echo ping | copilot -s', note: 'Verify non-interactive mode works (pipe on stdin).' },
    ],
  },
  'claude-code': {
    title: 'Claude Code CLI',
    bin: 'claude',
    docs: 'https://docs.anthropic.com/en/docs/claude-code',
    steps: [
      { cmd: 'npm install -g @anthropic-ai/claude-code', note: 'Install Claude Code (one-time).' },
      { cmd: 'claude', note: 'Launch once and sign in.' },
      { cmd: 'claude -p "say hello"', note: 'Verify non-interactive mode works.' },
    ],
  },
};

// The live model list (all vendors — Anthropic, OpenAI, Google, …) is read from
// the user's own `copilot help` at runtime via /api/copilot-models, since models
// vary by plan/version and unavailable slugs silently fall back. This curated set
// is only a fallback when the CLI can't be queried.
const COPILOT_FALLBACK_MODELS = [
  'claude-haiku-4.5',
  'claude-sonnet-4.5',
  'claude-sonnet-4.6',
  'gpt-5',
  'gemini-3-pro',
];
const COPILOT_DEFAULT_MODEL = 'claude-haiku-4.5';
const COPILOT_OTHER = '__other__';

// Heuristic: which models are strong enough for visual QA (screenshots). Larger
// multimodal models qualify; fast/mini/codex/lite variants are text-first.
function copilotVision(id: string): boolean {
  const s = id.toLowerCase();
  if (/haiku|mini|nano|codex|lite/.test(s)) return false;
  return /sonnet|opus|gpt-5|gpt-4o|gemini/.test(s);
}

const inputClass =
  'w-full bg-surface-2 border border-border-strong text-fg text-sm rounded-lg px-3 py-2.5 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 font-mono transition-all';
const labelClass = 'block text-xs font-semibold text-fg-muted uppercase tracking-wider mb-1.5';

type CliState = { checking: boolean; installed: boolean; path: string };

export default function SettingsPage() {
  const toast = useToast();
  const [provider, setProvider] = useState<ProviderId>('copilot');
  const [anthropicApiKey, setAnthropicApiKey] = useState('');
  const [openaiApiKey, setOpenaiApiKey] = useState('');
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState('');
  const [copilotModel, setCopilotModel] = useState(COPILOT_DEFAULT_MODEL);
  const [copilotCustom, setCopilotCustom] = useState(false);
  const [copilotModelIds, setCopilotModelIds] = useState<string[]>([]);
  const [hasAnthropicKey, setHasAnthropicKey] = useState(false);
  const [hasOpenaiKey, setHasOpenaiKey] = useState(false);
  const [cli, setCli] = useState<CliState>({ checking: false, installed: true, path: '' });
  const [saved, setSaved] = useState(false);
  const [envContent, setEnvContent] = useState('');
  const [envSaved, setEnvSaved] = useState(false);

  const isCliProvider = provider === 'copilot' || provider === 'claude-code';

  const loadCopilotModels = useCallback(() => {
    fetch('/api/copilot-models')
      .then((r) => r.json())
      .then((d: { models?: string[] }) => setCopilotModelIds(Array.isArray(d.models) ? d.models : []))
      .catch(() => setCopilotModelIds([]));
  }, []);

  const checkCli = useCallback((p: ProviderId) => {
    if (p !== 'copilot' && p !== 'claude-code') {
      setCli({ checking: false, installed: true, path: '' });
      return;
    }
    setCli({ checking: true, installed: true, path: '' });
    fetch(`/api/cli-status?provider=${p}`)
      .then((r) => r.json())
      .then((s: { installed?: boolean; path?: string }) => {
        setCli({ checking: false, installed: Boolean(s.installed), path: s.path ?? '' });
      })
      .catch(() => setCli({ checking: false, installed: false, path: '' }));
  }, []);

  useEffect(() => {
    fetch('/api/settings')
      .then((r) => r.json())
      .then((cfg: {
        provider?: ProviderId;
        hasAnthropicKey?: boolean;
        hasOpenaiKey?: boolean;
        openaiBaseUrl?: string;
        copilotModel?: string;
      }) => {
        const p = cfg.provider ?? 'copilot';
        setProvider(p);
        setHasAnthropicKey(Boolean(cfg.hasAnthropicKey));
        setHasOpenaiKey(Boolean(cfg.hasOpenaiKey));
        setOpenaiBaseUrl(cfg.openaiBaseUrl ?? '');
        if (cfg.copilotModel) setCopilotModel(cfg.copilotModel);
        checkCli(p);
        if (p === 'copilot') loadCopilotModels();
      })
      .catch(() => {});
  }, [checkCli, loadCopilotModels]);

  useEffect(() => {
    fetch('/api/env')
      .then((r) => r.json())
      .then((d: { content?: string }) => setEnvContent(d.content ?? ''))
      .catch(() => {});
  }, []);

  async function handleSaveEnv() {
    try {
      const res = await fetch('/api/env', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: envContent }),
      });
      if (!res.ok) {
        toast.error('Could not save credentials', `HTTP ${res.status}`);
        return;
      }
      setEnvSaved(true);
      setTimeout(() => setEnvSaved(false), 3000);
      toast.success('Credentials saved', 'Saved to .qa/.env (gitignored).');
    } catch (err) {
      toast.error('Could not save credentials', String(err));
    }
  }

  function onProviderChange(p: ProviderId) {
    setProvider(p);
    checkCli(p);
    if (p === 'copilot') loadCopilotModels();
  }

  async function handleSave() {
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, anthropicApiKey, openaiApiKey, openaiBaseUrl, copilotModel }),
      });
      if (!res.ok) {
        const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
        toast.error('Could not save settings', msg ?? `HTTP ${res.status}`);
        return;
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      toast.success('Settings saved', 'Saved to ~/.qa-runner/config.json.');
    } catch (err) {
      toast.error('Could not save settings', String(err));
    }
  }

  const guide = isCliProvider ? CLI_GUIDES[provider] : null;

  // Live models from `copilot help` (all vendors), or the curated fallback. The
  // currently-saved model is always included so it never silently drops to "Other".
  const liveCopilotIds = copilotModelIds.length ? copilotModelIds : COPILOT_FALLBACK_MODELS;
  const copilotOptionIds = Array.from(
    new Set([
      ...(copilotModel && copilotModel !== 'auto' && !copilotCustom ? [copilotModel] : []),
      ...liveCopilotIds,
    ]),
  );

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-lg px-4 sm:px-6 py-6 space-y-6">
        <div>
          <h1 className="text-2xl font-serif font-semibold text-fg tracking-tight">Settings</h1>
          <p className="text-sm text-fg-subtle mt-2 leading-relaxed">
            Configure your QA runner instance. Changes persist to{' '}
            <code className="text-accent font-mono text-xs">~/.qa-runner/config.json</code>.
          </p>
        </div>

        <div className="bg-surface border border-border rounded-xl p-5 space-y-5 shadow-subtle">
          <div>
            <label className={labelClass}>AI Provider</label>
            <select
              className={inputClass}
              value={provider}
              onChange={(e) => onProviderChange(e.target.value as ProviderId)}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <p className="text-sm text-fg-subtle mt-2 leading-relaxed">
              {PROVIDERS.find((p) => p.id === provider)?.blurb}
            </p>
          </div>

          {provider === 'anthropic' && (
            <div>
              <label className={labelClass}>Anthropic API Key</label>
              <input
                type="password"
                className={inputClass}
                value={anthropicApiKey}
                onChange={(e) => setAnthropicApiKey(e.target.value)}
                placeholder={hasAnthropicKey ? '•••••• (saved — leave blank to keep)' : 'sk-ant-...'}
              />
            </div>
          )}

          {provider === 'openai' && (
            <>
              <div>
                <label className={labelClass}>OpenAI API Key</label>
                <input
                  type="password"
                  className={inputClass}
                  value={openaiApiKey}
                  onChange={(e) => setOpenaiApiKey(e.target.value)}
                  placeholder={hasOpenaiKey ? '•••••• (saved — leave blank to keep)' : 'sk-...'}
                />
              </div>
              <div>
                <label className={labelClass}>Base URL (optional)</label>
                <input
                  type="text"
                  className={inputClass}
                  value={openaiBaseUrl}
                  onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                />
                <p className="text-sm text-fg-subtle mt-2 leading-relaxed">
                  Point at Azure OpenAI, GitHub Models, or a local OpenAI-compatible server.
                </p>
              </div>
            </>
          )}

          {provider === 'copilot' && (
            <div>
              <label className={labelClass}>Copilot Model</label>
              <select
                className={inputClass}
                value={copilotCustom ? COPILOT_OTHER : copilotModel || COPILOT_DEFAULT_MODEL}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === COPILOT_OTHER) {
                    setCopilotCustom(true);
                    setCopilotModel('');
                  } else {
                    setCopilotCustom(false);
                    setCopilotModel(v);
                  }
                }}
              >
                <option value="auto">Auto — let Copilot pick the best available</option>
                {copilotOptionIds.map((id) => (
                  <option key={id} value={id}>
                    {copilotVision(id) ? '👁 ' : ''}
                    {id}
                  </option>
                ))}
                <option value={COPILOT_OTHER}>Other… (enter a model id)</option>
              </select>

              {copilotCustom && (
                <input
                  type="text"
                  className={`${inputClass} mt-2`}
                  value={copilotModel}
                  onChange={(e) => setCopilotModel(e.target.value)}
                  placeholder="e.g. gemini-3-pro"
                />
              )}

              <div className="mt-2.5 rounded-lg border border-border bg-surface-2 p-3 space-y-1.5">
                <p className="text-xs font-semibold text-fg-muted">
                  👁 = visual-QA capable (screenshots / <code className="font-mono">--visual</code>)
                </p>
                <p className="text-sm text-fg-subtle leading-relaxed">
                  Copilot serves Anthropic, OpenAI, and Google models — this list is read live from
                  your <code className="text-accent font-mono text-xs">copilot</code> install
                  {copilotModelIds.length ? '' : ' (showing common defaults until it can be read)'}.
                  Screenshot assertions, failure diagnosis, self-heal, and generation need a 👁
                  model; the fast default, <strong>Claude Haiku 4.5</strong>, is ideal for text and
                  accessibility-tree (snapshot) assertions but won&apos;t see screenshots.
                </p>
                <p className="text-sm text-fg-subtle leading-relaxed">
                  <strong>Auto</strong> lets Copilot choose; <strong>Other…</strong> accepts any
                  model id your plan allows (see <code className="text-accent font-mono text-xs">copilot help</code>).
                </p>
              </div>
            </div>
          )}

          {/* CLI availability feedback + setup guide */}
          {guide && (
            <div
              className={`rounded-lg border p-4 space-y-3 ${
                cli.checking
                  ? 'border-border bg-surface-2'
                  : cli.installed
                    ? 'border-success/40 bg-success/5'
                    : 'border-warning/50 bg-warning/5'
              }`}
            >
              {cli.checking ? (
                <p className="text-sm text-fg-subtle">Checking for the <code className="font-mono text-xs">{guide.bin}</code> CLI…</p>
              ) : cli.installed ? (
                <p className="text-sm text-success font-medium flex items-center gap-1.5">
                  <CircleCheckIcon /> <code className="font-mono text-xs">{guide.bin}</code> CLI detected — you&apos;re ready to run.
                </p>
              ) : (
                <p className="text-sm text-warning font-semibold">
                  ⚠ The <code className="font-mono text-xs">{guide.bin}</code> CLI was not found on your PATH. Install and sign in to use {guide.title}:
                </p>
              )}

              {(!cli.installed || !cli.checking) && (
                <ol className="space-y-2.5">
                  {guide.steps.map((s, i) => (
                    <li key={s.cmd} className="text-sm">
                      <div className="flex gap-2">
                        <span className="text-fg-muted font-mono text-xs mt-1.5 shrink-0">{i + 1}.</span>
                        <div className="flex-1 min-w-0">
                          <code className="block bg-surface-2 border border-border-strong rounded-md px-2.5 py-1.5 font-mono text-xs text-fg overflow-x-auto">
                            {s.cmd}
                          </code>
                          <p className="text-fg-subtle text-xs mt-1 leading-relaxed">{s.note}</p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              <div className="flex items-center gap-3 pt-1">
                <a
                  href={guide.docs}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent text-xs font-medium hover:underline"
                >
                  Setup docs ↗
                </a>
                {!cli.checking && (
                  <button
                    onClick={() => checkCli(provider)}
                    className="text-fg-muted text-xs font-medium hover:text-fg"
                  >
                    Re-check
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="pt-1">
            <button
              onClick={handleSave}
              className={`px-5 py-2.5 rounded-lg text-sm font-semibold transition-all active:scale-[0.98] ${
                saved
                  ? 'bg-success text-white'
                  : 'bg-accent hover:bg-accent-hover text-white shadow-subtle hover:shadow-card'
              }`}
            >
              {saved ? (
                <>
                  <CircleCheckIcon /> Saved
                </>
              ) : (
                'Save Settings'
              )}
            </button>
          </div>
        </div>

        <div className="bg-surface border border-border rounded-xl p-5 space-y-4 shadow-subtle">
          <div>
            <h2 className="text-sm font-serif font-semibold text-fg tracking-tight">
              Test credentials &amp; secrets
            </h2>
            <p className="text-sm text-fg-subtle mt-1.5 leading-relaxed">
              Values for the site under test, stored in{' '}
              <code className="text-accent font-mono text-xs">.qa/.env</code> and referenced from
              your <code className="font-mono text-xs">.qa.md</code> files as{' '}
              <code className="text-accent font-mono text-xs">{'${VAR}'}</code> — used by{' '}
              <code className="font-mono text-xs">auth:</code> login and any step value.
            </p>
          </div>
          <textarea
            className={`${inputClass} h-40 resize-y`}
            value={envContent}
            onChange={(e) => setEnvContent(e.target.value)}
            placeholder={'QA_USERNAME=alice@example.com\nQA_PASSWORD=your-password'}
            spellCheck={false}
          />
          <p className="text-xs text-warning leading-relaxed">
            ⚠ Stored in plaintext on this machine and gitignored by default — never commit real
            secrets. In CI, set these as real environment variables instead.
          </p>
          <button
            onClick={handleSaveEnv}
            className={`px-5 py-2.5 rounded-lg text-sm font-semibold transition-all active:scale-[0.98] ${
              envSaved
                ? 'bg-success text-white'
                : 'bg-accent hover:bg-accent-hover text-white shadow-subtle hover:shadow-card'
            }`}
          >
            {envSaved ? (
              <>
                <CircleCheckIcon /> Saved
              </>
            ) : (
              'Save credentials'
            )}
          </button>
        </div>

        <div className="bg-surface border border-border rounded-xl p-5 space-y-3 shadow-subtle">
          <h2 className="text-sm font-serif font-semibold text-fg tracking-tight">About qa-runner</h2>
          <div className="text-sm text-fg-subtle space-y-2 leading-relaxed">
            <p>Write tests in plain English Markdown (<code className="text-accent font-mono">.qa.md</code>).</p>
            <p>The AI evaluates assertions using the page&apos;s accessibility tree — no selectors needed.</p>
            <p>When a step fails, the self-healer proposes a fix and asks for your permission before applying it.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
