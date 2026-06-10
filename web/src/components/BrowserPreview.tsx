'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { CircleCheckIcon } from './icons';

interface ElementInfo {
  tag: string;
  id: string | null;
  classes: string[];
  ariaLabel: string | null;
  ariaRole: string | null;
  text: string | null;
  selector: string;
  rect: { x: number; y: number; width: number; height: number };
}

interface InteractResult {
  base64?: string;
  element?: ElementInfo | null;
  ok?: boolean;
  error?: string;
}

interface Step {
  id: string;
  text: string;
  editing: boolean;
}

function elementLabel(el: ElementInfo): string {
  return el.ariaLabel ?? el.text ?? el.selector;
}

async function interact(
  sessionId: string,
  cmd: Record<string, unknown>
): Promise<InteractResult> {
  const res = await fetch('/api/preview/interact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, ...cmd }),
  });
  return res.json() as Promise<InteractResult>;
}

export default function BrowserPreview({
  onAddStep,
}: {
  onAddStep?: (step: string) => void;
}) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [url, setUrl] = useState('http://localhost:3000');
  const [urlInput, setUrlInput] = useState('http://localhost:3000');
  const [inspectMode, setInspectMode] = useState(false);
  const [popup, setPopup] = useState<{
    displayX: number;
    displayY: number;
    element: ElementInfo;
  } | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [savePath, setSavePath] = useState('tests/inspector.qa.md');
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [navigating, setNavigating] = useState(false);
  const [inspecting, setInspecting] = useState(false);

  const imgRef = useRef<HTMLImageElement>(null);
  const sessionIdRef = useRef<string | null>(null);
  const pollingActiveRef = useRef(false);

  const [launching, setLaunching] = useState(false);

  // Cleanup session on unmount
  useEffect(() => {
    return () => {
      const sid = sessionIdRef.current;
      if (sid) {
        void fetch('/api/preview/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: sid }),
        });
        sessionIdRef.current = null;
      }
    };
  }, []);

  async function startSession(): Promise<void> {
    setLaunching(true);
    setError(null);
    try {
      const res = await fetch('/api/preview/start', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { sessionId: sid } = (await res.json()) as { sessionId: string };
      setSessionId(sid);
      sessionIdRef.current = sid;
    } catch (err) {
      setError(`Failed to start preview: ${String(err)}`);
    } finally {
      setLaunching(false);
    }
  }

  // Poll screenshots once sessionId is ready
  useEffect(() => {
    if (!sessionId) return;

    const interval = setInterval(async () => {
      if (pollingActiveRef.current) return;
      pollingActiveRef.current = true;
      try {
        const result = await interact(sessionId, { type: 'screenshot' });
        if (result.base64) {
          setScreenshotUrl(`data:image/png;base64,${result.base64}`);
        }
      } catch {
        // ignore poll failures
      } finally {
        pollingActiveRef.current = false;
      }
    }, 500);

    return () => clearInterval(interval);
  }, [sessionId]);

  const navigate = useCallback(
    async (targetUrl: string): Promise<void> => {
      if (!sessionId) return;
      setNavigating(true);
      setError(null);
      try {
        await interact(sessionId, { type: 'navigate', url: targetUrl });
        setUrl(targetUrl);
      } catch (err) {
        setError(`Navigate failed: ${String(err)}`);
      } finally {
        setNavigating(false);
      }
    },
    [sessionId]
  );

  const handleImageClick = useCallback(
    async (e: React.MouseEvent<HTMLImageElement>): Promise<void> => {
      if (!sessionId || !imgRef.current) return;

      const imgRect = imgRef.current.getBoundingClientRect();
      const offsetX = e.clientX - imgRect.left;
      const offsetY = e.clientY - imgRect.top;

      const vpX = Math.round((offsetX / imgRef.current.clientWidth) * 1280);
      const vpY = Math.round((offsetY / imgRef.current.clientHeight) * 800);

      if (inspectMode) {
        setPopup(null);
        setInspecting(true);
        try {
          const result = await interact(sessionId, { type: 'inspect', x: vpX, y: vpY });
          if (result.base64) {
            setScreenshotUrl(`data:image/png;base64,${result.base64}`);
          }
          if (result.element) {
            setPopup({ displayX: offsetX, displayY: offsetY, element: result.element });
          }
        } catch (err) {
          setError(`Inspect failed: ${String(err)}`);
        } finally {
          setInspecting(false);
        }
      } else {
        try {
          await interact(sessionId, { type: 'click', x: vpX, y: vpY });
        } catch {
          // ignore click failures
        }
      }
    },
    [sessionId, inspectMode]
  );

  function addStep(text: string): void {
    const id = String(Date.now() + Math.random());
    setSteps((prev) => [...prev, { id, text, editing: false }]);
    onAddStep?.(text);
    setPopup(null);
  }

  function removeStep(id: string): void {
    setSteps((prev) => prev.filter((s) => s.id !== id));
  }

  function setStepEditing(id: string, editing: boolean): void {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, editing } : s)));
  }

  function updateStepText(id: string, text: string): void {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, text } : s)));
  }

  function moveStep(id: string, dir: -1 | 1): void {
    setSteps((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx === -1) return prev;
      const newIdx = idx + dir;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const next = [...prev];
      const a = next[idx];
      const b = next[newIdx];
      if (!a || !b) return prev;
      next[idx] = b;
      next[newIdx] = a;
      return next;
    });
  }

  async function saveAsTest(): Promise<void> {
    if (!savePath.trim() || steps.length === 0) return;
    setSaving(true);
    setSaveSuccess(false);
    setError(null);
    try {
      const suiteName =
        savePath
          .replace(/.*\//, '')
          .replace(/\.qa\.md$/, '')
          .replace(/-/g, ' ')
          .replace(/^\w/, (c) => c.toUpperCase()) || 'Inspector Test';
      const stepLines = steps.map((s) => `- ${s.text}`).join('\n');
      const content = `---\nsuite: ${suiteName}\nbase_url: ${url}\n---\n\n## Test: ${suiteName}\npriority: medium\n\n${stepLines}\n- Screenshot: end-state\n`;
      const res = await fetch('/api/files/content', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: savePath, content }),
      });
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      setError(`Save failed: ${String(err)}`);
    } finally {
      setSaving(false);
    }
  }

  const isReady = !!sessionId;

  return (
    <div className="flex flex-col md:flex-row h-full min-h-0 bg-app overflow-hidden">
      {/* Left: browser screenshot */}
      <div className="flex flex-col flex-1 min-w-0 min-h-0 md:border-r border-border">
        {/* URL bar */}
        <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-b border-border bg-surface">
          <button
            onClick={() => void navigate(urlInput)}
            disabled={!isReady || navigating}
            className="px-2 py-1 rounded text-xs bg-surface-3 text-fg-muted hover:bg-surface-3 disabled:opacity-40 shrink-0"
          >
            {navigating ? '…' : '→'}
          </button>
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void navigate(urlInput);
            }}
            placeholder="http://localhost:3000"
            className="flex-1 bg-surface-2 text-fg text-xs font-mono px-2 py-1 rounded border border-border-strong focus:outline-none focus:border-accent"
          />
          <button
            onClick={() => {
              setInspectMode((m) => !m);
              setPopup(null);
            }}
            title="Inspect mode — click element to add step"
            className={`shrink-0 px-2 py-1 rounded text-xs font-medium transition-colors ${
              inspectMode
                ? 'bg-accent text-white'
                : 'bg-surface-3 text-fg-muted hover:bg-surface-3'
            }`}
          >
            {inspectMode ? '◎ Inspecting' : '◎ Inspect'}
          </button>
        </div>

        {/* Screenshot area */}
        <div className="relative flex-1 overflow-hidden flex items-center justify-center bg-surface">
          {!isReady && (
            <div className="flex flex-col items-center gap-4 text-fg-subtle">
              <div className="text-4xl opacity-20">◎</div>
              <p className="text-sm">Launch a browser to start inspecting</p>
              <button
                onClick={() => void startSession()}
                disabled={launching}
                className="px-5 py-2 rounded-lg bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                {launching ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : null}
                {launching ? 'Launching...' : 'Launch Browser'}
              </button>
              {error && <p className="text-danger text-xs">{error}</p>}
            </div>
          )}
          {isReady && !screenshotUrl && (
            <div className="text-fg-subtle text-sm font-mono">Navigate to a URL to begin</div>
          )}
          {screenshotUrl && (
            <div className="relative w-full h-full flex items-start justify-center overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={imgRef}
                src={screenshotUrl}
                alt="Browser preview"
                className={`max-w-full object-contain select-none ${
                  inspectMode ? 'cursor-crosshair' : 'cursor-default'
                } ${inspecting ? 'opacity-70' : ''}`}
                onClick={(e) => void handleImageClick(e)}
                draggable={false}
              />

              {/* Inspect popup */}
              {popup && (
                <div
                  className="absolute z-50 bg-surface-2 border border-accent rounded-lg shadow-xl p-3 min-w-48 max-w-72"
                  style={{
                    left: Math.min(popup.displayX + 12, (imgRef.current?.clientWidth ?? 400) - 300),
                    top: Math.min(popup.displayY + 12, (imgRef.current?.clientHeight ?? 400) - 120),
                  }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-accent text-xs font-mono font-semibold">
                      {popup.element.tag}
                      {popup.element.ariaRole ? ` [${popup.element.ariaRole}]` : ''}
                    </span>
                    <button
                      onClick={() => setPopup(null)}
                      className="text-fg-subtle hover:text-fg-muted text-xs ml-2"
                    >
                      ✕
                    </button>
                  </div>
                  {elementLabel(popup.element) && (
                    <p className="text-fg-muted text-xs mb-2 leading-snug break-words">
                      {elementLabel(popup.element)}
                    </p>
                  )}
                  <p className="text-fg-subtle text-xs font-mono mb-3 break-all">
                    {popup.element.selector}
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() =>
                        addStep(`Click: ${elementLabel(popup.element)}`)
                      }
                      className="flex-1 px-2 py-1 rounded text-xs bg-accent hover:bg-accent text-white font-medium"
                    >
                      + Click
                    </button>
                    <button
                      onClick={() =>
                        addStep(
                          `Assert: ${elementLabel(popup.element)} is visible`
                        )
                      }
                      className="flex-1 px-2 py-1 rounded text-xs bg-surface-3 hover:bg-surface-3 text-fg font-medium"
                    >
                      + Assert
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Status overlays */}
          {inspecting && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="bg-surface/80 text-accent text-xs font-mono px-3 py-1 rounded-full">
                Inspecting…
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right: steps panel */}
      <div className="w-full md:w-80 md:shrink-0 max-h-[40dvh] md:max-h-none flex flex-col bg-surface border-t md:border-t-0 border-border">
        <div className="shrink-0 px-4 py-3 border-b border-border flex items-center justify-between">
          <span className="text-xs text-fg-muted font-semibold uppercase tracking-wider">
            Test Steps
          </span>
          {steps.length > 0 && (
            <span className="text-xs text-fg-subtle font-mono">{steps.length}</span>
          )}
        </div>

        {/* Steps list */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {steps.length === 0 && (
            <p className="text-fg-subtle text-xs font-mono text-center py-6">
              {inspectMode
                ? 'Click an element in the browser to add steps'
                : 'Enable Inspect mode and click elements'}
            </p>
          )}
          {steps.map((step, idx) => (
            <div
              key={step.id}
              className="group flex items-start gap-1.5 bg-surface-2/60 rounded px-2 py-1.5 hover:bg-surface-2"
            >
              <span className="text-fg-subtle text-xs font-mono shrink-0 mt-0.5 tabular-nums w-4 text-right">
                {idx + 1}
              </span>
              {step.editing ? (
                <input
                  autoFocus
                  type="text"
                  value={step.text}
                  onChange={(e) => updateStepText(step.id, e.target.value)}
                  onBlur={() => setStepEditing(step.id, false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      setStepEditing(step.id, false);
                    }
                  }}
                  className="flex-1 bg-surface-3 text-fg text-xs font-mono px-1 py-0.5 rounded focus:outline-none focus:ring-1 focus:ring-accent min-w-0"
                />
              ) : (
                <span
                  className="flex-1 text-fg-muted text-xs font-mono leading-snug break-words cursor-text min-w-0"
                  onClick={() => setStepEditing(step.id, true)}
                  title="Click to edit"
                >
                  {step.text}
                </span>
              )}
              <div className="shrink-0 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={() => moveStep(step.id, -1)}
                  disabled={idx === 0}
                  className="text-fg-subtle hover:text-fg-muted disabled:opacity-20 text-xs px-0.5"
                  title="Move up"
                >
                  ↑
                </button>
                <button
                  onClick={() => moveStep(step.id, 1)}
                  disabled={idx === steps.length - 1}
                  className="text-fg-subtle hover:text-fg-muted disabled:opacity-20 text-xs px-0.5"
                  title="Move down"
                >
                  ↓
                </button>
                <button
                  onClick={() => removeStep(step.id)}
                  className="text-fg-subtle hover:text-danger text-xs px-0.5"
                  title="Remove"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Save as test */}
        <div className="shrink-0 border-t border-border p-3 space-y-2">
          {error && (
            <p className="text-danger text-xs break-words">{error}</p>
          )}
          <input
            type="text"
            value={savePath}
            onChange={(e) => setSavePath(e.target.value)}
            placeholder="tests/my-test.qa.md"
            className="w-full bg-surface-2 text-fg-muted text-xs font-mono px-2 py-1.5 rounded border border-border-strong focus:outline-none focus:border-accent"
          />
          <button
            onClick={() => void saveAsTest()}
            disabled={saving || steps.length === 0 || !savePath.trim()}
            className={`w-full py-1.5 rounded text-xs font-medium transition-colors ${
              saveSuccess
                ? 'bg-success text-white'
                : 'bg-accent hover:bg-accent text-white disabled:opacity-40'
            }`}
          >
            {saving ? 'Saving…' : saveSuccess ? <><CircleCheckIcon /> Saved</> : 'Save as test'}
          </button>
        </div>
      </div>
    </div>
  );
}
