'use client';

import { useState } from 'react';
import { CircleCheckIcon } from './icons';
import { useToast } from './ToastProvider';

interface Props {
  defaultUrl?: string;
  onClose: () => void;
  onSaveAndRun: (filePath: string) => void;
}

export default function AIGeneratorModal({ defaultUrl = 'http://localhost:3000', onClose, onSaveAndRun }: Props) {
  const toast = useToast();
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState(defaultUrl);
  const [loading, setLoading] = useState(false);
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [savePath, setSavePath] = useState('generated.qa.md');
  const [saved, setSaved] = useState(false);

  async function handleGenerate() {
    setLoading(true);
    setError('');
    setContent('');
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description, baseUrl: url }),
      });
      const data = await res.json() as { content?: string; error?: string };
      if (data.error) setError(data.error);
      else if (data.content) setContent(data.content);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  async function saveFile(): Promise<boolean> {
    try {
      const res = await fetch('/api/files', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: savePath, content }),
      });
      if (!res.ok) {
        const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
        toast.error('Could not save the test file', msg ?? `HTTP ${res.status}`);
        return false;
      }
      return true;
    } catch (err) {
      toast.error('Could not save the test file', String(err));
      return false;
    }
  }

  async function handleSave() {
    if (await saveFile()) {
      setSaved(true);
      toast.success('Test saved', savePath);
    }
  }

  async function handleSaveAndRun() {
    if (!(await saveFile())) return;
    onSaveAndRun(savePath);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-surface border border-border-strong rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-fg">✨ Generate Test with AI</h2>
            <p className="text-xs text-fg-subtle mt-0.5">Describe what to test — Claude writes the .qa.md</p>
          </div>
          <button onClick={onClose} className="text-fg-subtle hover:text-fg-muted text-lg leading-none transition-colors">✕</button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 log-scroll">
          <div>
            <label className="block text-xs text-fg-subtle mb-1.5">App URL</label>
            <input
              type="url"
              className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-2 focus:outline-none focus:border-accent font-mono"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="http://localhost:3001"
            />
          </div>

          <div>
            <label className="block text-xs text-fg-subtle mb-1.5">Describe the test scenario</label>
            <textarea
              className="w-full h-28 bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-2 focus:outline-none focus:border-accent resize-none"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Test that a user can log in with valid credentials, see their dashboard, and log out successfully"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-danger/40 bg-danger-soft p-3 text-xs text-danger">{error}</div>
          )}

          {content && (
            <div className="space-y-3">
              <label className="block text-xs text-fg-subtle">Generated test file — edit before saving if needed</label>
              <textarea
                className="w-full h-56 bg-app border border-border-strong rounded-lg p-4 font-mono text-xs text-fg-muted resize-none focus:outline-none focus:border-accent log-scroll"
                value={content}
                onChange={(e) => setContent(e.target.value)}
              />
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  className="flex-1 bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-2 focus:outline-none focus:border-accent font-mono"
                  value={savePath}
                  onChange={(e) => setSavePath(e.target.value)}
                  placeholder="generated.qa.md"
                />
                <button
                  onClick={handleSave}
                  disabled={saved}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
                    saved
                      ? 'bg-success-soft border border-success/40 text-success cursor-default'
                      : 'border border-border-strong hover:border-border-strong text-fg-muted hover:text-white'
                  }`}
                >
                  {saved ? <><CircleCheckIcon /> Saved</> : 'Save'}
                </button>
                <button
                  onClick={handleSaveAndRun}
                  className="px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-white text-sm font-semibold whitespace-nowrap transition-colors"
                >
                  ▶ Save & Run
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer — only show when no content yet */}
        {!content && (
          <div className="p-5 border-t border-border">
            <button
              onClick={handleGenerate}
              disabled={loading || !description.trim()}
              className={`w-full py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                loading || !description.trim()
                  ? 'bg-surface-2 text-fg-subtle cursor-not-allowed'
                  : 'bg-accent hover:bg-accent-hover text-white'
              }`}
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-3 h-3 border-2 border-accent border-t-transparent rounded-full animate-spin inline-block" />
                  Generating…
                </span>
              ) : '✨ Generate Tests'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
