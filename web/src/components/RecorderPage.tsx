'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { CircleCheckIcon } from './icons';
import { useToast } from './ToastProvider';
import type { SSEEvent } from '@/types/qa-runner';

type RecorderStatus = 'idle' | 'starting' | 'recording' | 'done';

interface RecStep {
  id: string;
  text: string;
}

interface InteractResult {
  base64?: string;
  ok?: boolean;
  error?: string;
}

async function recorderInteract(
  sessionId: string,
  cmd: Record<string, unknown>,
): Promise<InteractResult> {
  const res = await fetch('/api/recorder/interact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, ...cmd }),
  });
  return res.json() as Promise<InteractResult>;
}

const SPECIAL_KEYS: Record<string, string> = {
  Enter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Tab: 'Tab',
  Escape: 'Escape',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
};

export default function RecorderPage() {
  const toast = useToast();
  const [baseUrl, setBaseUrl] = useState('http://localhost:3001');
  const [disableCors, setDisableCors] = useState(true);
  const [urlInput, setUrlInput] = useState('http://localhost:3001');
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [steps, setSteps] = useState<RecStep[]>([]);
  const [content, setContent] = useState<string | null>(null);
  const [outputPath, setOutputPath] = useState('recorded.qa.md');
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [navigating, setNavigating] = useState(false);

  const esRef = useRef<EventSource | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const stepsRef = useRef<RecStep[]>([]);
  const pollingActiveRef = useRef(false);
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const baseUrlRef = useRef(baseUrl);
  useEffect(() => { baseUrlRef.current = baseUrl; }, [baseUrl]);

  // Cleanup session on unmount
  useEffect(() => {
    return () => {
      const sid = sessionIdRef.current;
      if (sid) {
        void fetch('/api/recorder/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: sid }),
        });
      }
    };
  }, []);

  // Poll screenshots while recording
  useEffect(() => {
    if (status !== 'recording' || !sessionId) {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
      return undefined;
    }

    const pollOnce = async (): Promise<void> => {
      if (pollingActiveRef.current) return;
      pollingActiveRef.current = true;
      try {
        const result = await recorderInteract(sessionId, { type: 'screenshot' });
        if (result.base64) setScreenshotUrl(`data:image/png;base64,${result.base64}`);
      } catch {
        // ignore poll failures
      } finally {
        pollingActiveRef.current = false;
      }
    };

    pollingIntervalRef.current = setInterval(() => { void pollOnce(); }, 500);

    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [sessionId, status]);

  function buildContent(currentSteps: RecStep[]): string {
    const stepLines = currentSteps.map((s) => s.text).join('\n');
    return `---\nsuite: Recorded Session\nbase_url: ${baseUrlRef.current}\ntags: [recorded]\n---\n\n## Test: Recorded Flow\npriority: medium\n\n${stepLines}\n- Screenshot: end-state\n`;
  }

  async function handleStart(): Promise<void> {
    setSteps([]);
    stepsRef.current = [];
    setContent(null);
    setSaved(false);
    setSaveError(null);
    setScreenshotUrl(null);
    setStatus('starting');
    setUrlInput(baseUrl);
    baseUrlRef.current = baseUrl;

    let res: Response;
    try {
      res = await fetch('/api/recorder/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl, disableCors }),
      });
    } catch (err) {
      setStatus('idle');
      toast.error('Could not start the recorder', String(err));
      return;
    }
    if (!res.ok) {
      const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
      setStatus('idle');
      toast.error('Could not start the recorder', msg ?? `HTTP ${res.status}`);
      return;
    }
    const { sessionId: id } = (await res.json()) as { sessionId: string };
    setSessionId(id);
    sessionIdRef.current = id;
    setStatus('recording');

    const es = new EventSource(`/api/recorder/stream?sessionId=${id}`);
    esRef.current = es;

    es.onmessage = (e) => {
      const event = JSON.parse(e.data as string) as SSEEvent;
      if (event.type === 'recorder_step') {
        const step: RecStep = { id: `${Date.now()}-${Math.random()}`, text: event.stepMarkdown };
        setSteps((s) => {
          const next = [...s, step];
          stepsRef.current = next; // keep ref in sync for fallback
          return next;
        });
      } else if (event.type === 'recorder_done') {
        setContent(event.content);
        setStatus('done');
        es.close();
      }
    };

    es.onerror = () => {
      es.close();
      // Build content from captured steps so the save panel still appears
      setContent((c) => c ?? buildContent(stepsRef.current));
      setStatus((s) => (s === 'recording' ? 'done' : s));
    };
  }

  async function handleStop(): Promise<void> {
    const sid = sessionIdRef.current;
    if (!sid) return;
    // Send stop FIRST — the bridge will emit recorder_done through the SSE stream
    // before exiting, so the onmessage handler will receive the content.
    // Only force-close the SSE as a fallback if done doesn't arrive.
    await fetch('/api/recorder/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sid }),
    });
    // Fallback: if recorder_done wasn't received (e.g. bridge already dead), close now
    if (esRef.current?.readyState !== EventSource.CLOSED) {
      setTimeout(() => {
        esRef.current?.close();
        setContent((c) => c ?? buildContent(stepsRef.current));
        setStatus((s) => (s === 'recording' ? 'done' : s));
      }, 1500);
    }
  }

  const navigate = useCallback(async (targetUrl: string): Promise<void> => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    setNavigating(true);
    try {
      await recorderInteract(sid, { type: 'navigate', url: targetUrl });
      setUrlInput(targetUrl);
    } catch {
      // ignore
    } finally {
      setNavigating(false);
    }
  }, []);

  const handleImageClick = useCallback(
    async (e: React.MouseEvent<HTMLImageElement>): Promise<void> => {
      const sid = sessionIdRef.current;
      if (!sid || !imgRef.current || status !== 'recording') return;
      const imgRect = imgRef.current.getBoundingClientRect();
      const vpX = Math.round(((e.clientX - imgRect.left) / imgRef.current.clientWidth) * 1280);
      const vpY = Math.round(((e.clientY - imgRect.top) / imgRef.current.clientHeight) * 800);
      try {
        await recorderInteract(sid, { type: 'click', x: vpX, y: vpY });
        imgRef.current?.focus();
      } catch {
        // ignore
      }
    },
    [status],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLImageElement>): void => {
      const sid = sessionIdRef.current;
      if (!sid || status !== 'recording') return;
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      if (e.key.length === 1) {
        void recorderInteract(sid, { type: 'type', text: e.key });
      } else {
        const pw = SPECIAL_KEYS[e.key];
        if (pw) void recorderInteract(sid, { type: 'key', key: pw });
      }
    },
    [status],
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLImageElement>): void => {
      const sid = sessionIdRef.current;
      if (!sid || status !== 'recording') return;
      e.preventDefault();
      const text = e.clipboardData.getData('text/plain');
      if (text) void recorderInteract(sid, { type: 'type', text });
    },
    [status],
  );

  function updateStep(id: string, text: string): void {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, text } : s)));
  }

  function deleteStep(id: string): void {
    setSteps((prev) => prev.filter((s) => s.id !== id));
  }

  function insertAssertAt(index: number): void {
    setSteps((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, { id: `assert-${Date.now()}`, text: '- Assert: ' });
      return next;
    });
  }

  async function handleSave(): Promise<void> {
    if (!content) return;
    setSaveError(null);
    setSaved(false);
    try {
      const res = await fetch('/api/files', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: outputPath, content }),
      });
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      setSaved(true);
      // Auto-reset so the button re-enables after 3s
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setSaveError(String(err));
    }
  }

  function handleCopy(): void {
    if (!content) return;
    const fallback = () => {
      const el = document.createElement('textarea');
      el.value = content;
      el.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    };
    if (navigator.clipboard) {
      navigator.clipboard.writeText(content).catch(fallback);
    } else {
      fallback();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleReset(): void {
    setStatus('idle');
    setSteps([]);
    setContent(null);
    setSaved(false);
    setSaveError(null);
    setScreenshotUrl(null);
    setSessionId(null);
    sessionIdRef.current = null;
    esRef.current?.close();
    esRef.current = null;
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-3 p-3 md:p-4 overflow-y-auto md:overflow-hidden">
      {/* Controls bar */}
      <div className="shrink-0 bg-surface border border-border rounded-lg p-4">
        {status === 'idle' ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="url"
                className="flex-1 min-w-48 bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-1.5 focus:outline-none focus:border-accent font-mono"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://your-app.com"
              />
              <button
                onClick={() => void handleStart()}
                className="shrink-0 px-5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold text-sm transition-colors"
              >
                ⏺ Start Recording
              </button>
            </div>
            <label className="flex items-center gap-2 cursor-pointer w-fit">
              <input
                type="checkbox"
                className="w-3.5 h-3.5 rounded accent-accent"
                checked={disableCors}
                onChange={(e) => setDisableCors(e.target.checked)}
              />
              <span className="text-xs text-fg-muted">Disable CORS</span>
            </label>
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            {status === 'starting' && (
              <>
                <div className="w-4 h-4 rounded-full border-2 border-accent/30 border-t-accent animate-spin shrink-0" />
                <span className="text-sm text-fg-muted">Starting browser…</span>
                <span className="flex-1 text-xs text-fg-subtle font-mono truncate">{baseUrl}</span>
              </>
            )}
            {status === 'recording' && (
              <>
                <button
                  onClick={() => void navigate(urlInput)}
                  disabled={navigating}
                  className="px-2 py-1.5 rounded bg-surface-3 text-fg-muted hover:bg-surface-3 text-xs disabled:opacity-40 shrink-0"
                >
                  {navigating ? '…' : '→'}
                </button>
                <input
                  type="text"
                  className="flex-1 bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-1.5 focus:outline-none focus:border-accent font-mono"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void navigate(urlInput); }}
                  placeholder="https://your-app.com"
                />
                <span className="flex items-center gap-1.5 text-xs text-danger shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-danger animate-ping" />
                  Recording
                </span>
                <button
                  onClick={() => void handleStop()}
                  className="shrink-0 px-4 py-1.5 rounded-lg bg-danger-soft hover:bg-danger/20 border border-danger/40 text-danger text-sm font-medium transition-colors"
                >
                  ■ Stop
                </button>
              </>
            )}
            {status === 'done' && (
              <>
                <span className="flex-1 text-sm text-fg-muted font-mono truncate">{urlInput}</span>
                <button
                  onClick={handleReset}
                  className="shrink-0 px-4 py-1.5 rounded-lg border border-border-strong hover:border-border-strong text-fg-muted hover:text-fg text-sm transition-colors"
                >
                  ↺ Record Again
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Main area */}
      {status === 'idle' ? (
        <div className="flex-1 flex items-center justify-center text-fg-subtle">
          <div className="text-center space-y-2">
            <div className="text-5xl opacity-30">⏺</div>
            <p className="text-sm">Enter a URL above and start recording</p>
            <p className="text-xs">
              Clicks in the embedded browser are captured automatically as test steps
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col md:flex-row gap-3 min-h-0">
          {/* Left: live browser screenshot */}
          <div className="flex-1 min-h-[45dvh] md:min-h-0 bg-surface border border-border rounded-lg overflow-hidden flex flex-col min-w-0">
            <div className="shrink-0 px-3 py-2 border-b border-border flex items-center gap-2">
              <span className="text-xs text-fg-subtle font-medium">Browser</span>
              {status === 'recording' && (
                <span className="text-xs text-fg-subtle">
                  — click to interact · click an input then type to fill it
                </span>
              )}
              {status === 'done' && <span className="text-xs text-fg-subtle">— session ended</span>}
            </div>
            <div className="flex-1 overflow-auto flex items-start justify-center bg-black/30">
              {!screenshotUrl ? (
                <div className="flex flex-col items-center justify-center w-full h-full gap-3 text-fg-subtle">
                  {status === 'starting' || status === 'recording' ? (
                    <>
                      <div className="w-8 h-8 rounded-full border-2 border-accent/20 border-t-accent animate-spin" />
                      <span className="text-sm">
                        {status === 'starting' ? 'Launching browser…' : 'Waiting for screenshot…'}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm">No preview</span>
                  )}
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  ref={imgRef}
                  src={screenshotUrl}
                  alt="Browser preview"
                  tabIndex={status === 'recording' ? 0 : -1}
                  className={`max-w-full object-contain select-none outline-none ${
                    status === 'recording'
                      ? 'cursor-pointer focus:ring-2 focus:ring-accent'
                      : 'cursor-default'
                  }`}
                  onClick={(e) => void handleImageClick(e)}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  draggable={false}
                />
              )}
            </div>
          </div>

          {/* Right: steps + generated output */}
          <div className="w-full md:w-80 md:shrink-0 flex flex-col gap-3 min-h-0">
            {/* Steps list */}
            <div
              className="bg-surface border border-border rounded-lg overflow-hidden flex flex-col"
              style={{ minHeight: 0, flex: '1 1 0' }}
            >
              <div className="shrink-0 px-4 py-3 border-b border-border flex items-center justify-between">
                <span className="text-sm font-medium text-fg-muted">Recorded steps</span>
                <span className="text-xs text-fg-subtle font-mono">{steps.length}</span>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-0.5 log-scroll">
                {steps.length === 0 ? (
                  <p className="text-fg-subtle text-xs font-mono text-center py-6">
                    {status === 'starting'
                      ? 'Starting browser…'
                      : status === 'recording'
                      ? 'Click in the browser to capture steps…'
                      : 'No steps captured'}
                  </p>
                ) : (
                  steps.map((step, i) => (
                    <div key={step.id}>
                      <div className="flex items-center gap-1.5 group rounded hover:bg-surface-2/60 px-1 py-1">
                        <span className="text-fg-subtle shrink-0 w-4 text-right tabular-nums text-xs font-mono">
                          {i + 1}
                        </span>
                        <input
                          className="flex-1 bg-transparent font-mono text-xs text-fg-muted focus:outline-none focus:bg-surface-2 rounded px-1 py-0.5 min-w-0"
                          value={step.text}
                          onChange={(e) => {
                            updateStep(step.id, e.target.value);
                            setSaved(false);
                          }}
                        />
                        <button
                          onClick={() => deleteStep(step.id)}
                          className="shrink-0 text-fg-subtle hover:text-danger text-xs px-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Remove step"
                        >
                          ✕
                        </button>
                      </div>
                      <div className="flex justify-center opacity-0 hover:opacity-100 transition-opacity h-3 group/add relative">
                        <button
                          onClick={() => insertAssertAt(i)}
                          className="absolute -translate-y-1/2 top-1/2 text-[10px] text-fg-subtle hover:text-success bg-surface border border-border-strong hover:border-success/50 px-2 py-0.5 rounded transition-colors"
                        >
                          + assert
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
              {steps.length > 0 && status === 'done' && (
                <div className="shrink-0 px-3 py-2 border-t border-border">
                  <button
                    onClick={() => setContent(buildContent(steps))}
                    className="w-full text-xs text-fg-subtle hover:text-accent hover:bg-surface-2 rounded py-1 transition-colors"
                    title="Regenerate the .qa.md from the current step list"
                  >
                    ↻ Sync content from steps
                  </button>
                </div>
              )}
            </div>

            {/* Generated output (editable) */}
            {content !== null && (
              <div className="bg-surface border border-border rounded-lg overflow-hidden flex flex-col shrink-0">
                <div className="shrink-0 px-4 py-2.5 border-b border-border flex items-center gap-2">
                  <span className="text-xs font-medium text-fg-muted">Generated .qa.md</span>
                  <span className="text-xs text-fg-subtle">· editable</span>
                </div>
                <textarea
                  className="w-full p-3 font-mono text-xs text-fg-muted bg-transparent resize-none focus:outline-none focus:ring-1 focus:ring-inset focus:ring-accent/60"
                  rows={10}
                  value={content}
                  onChange={(e) => { setContent(e.target.value); setSaved(false); }}
                  spellCheck={false}
                />
                <div className="shrink-0 px-3 py-2.5 border-t border-border space-y-2">
                  {saveError && (
                    <p className="text-danger text-xs break-words">{saveError}</p>
                  )}
                  {/* Copy to clipboard — paste directly into qa.md */}
                  <button
                    onClick={handleCopy}
                    className={`w-full py-1.5 rounded text-xs font-medium transition-colors ${
                      copied
                        ? 'bg-success-soft text-success'
                        : 'bg-surface-2 hover:bg-surface-3 text-fg-muted border border-border-strong hover:border-border-strong'
                    }`}
                  >
                    {copied ? <><CircleCheckIcon /> Copied to clipboard</> : '⎘ Copy — paste into qa.md'}
                  </button>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      className="flex-1 bg-surface-2 border border-border-strong text-fg text-xs rounded px-2 py-1.5 focus:outline-none focus:border-accent font-mono min-w-0"
                      value={outputPath}
                      onChange={(e) => { setOutputPath(e.target.value); setSaved(false); }}
                      placeholder="recorded.qa.md"
                    />
                    <button
                      onClick={() => void handleSave()}
                      className={`shrink-0 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                        saved
                          ? 'bg-success-soft text-success'
                          : 'bg-accent hover:bg-accent-hover text-white'
                      }`}
                    >
                      {saved ? <><CircleCheckIcon /> Saved</> : 'Save to file'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
