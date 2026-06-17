'use client';

import { useState, useCallback, useRef, useEffect, useMemo, type MouseEvent } from 'react';
import RunPanel from './RunPanel';
import LiveLog from './LiveLog';
import TestCard from './TestCard';
import ProgressBar from './ProgressBar';
import ScreenshotModal from './ScreenshotModal';
import FilterTabs from './FilterTabs';
import AIGeneratorModal from './AIGeneratorModal';
import { CircleCheckIcon, CircleXIcon } from './icons';
import { useToast } from './ToastProvider';
import { screenshotUrl } from '@/lib/screenshot-url';
import type { SSEEvent, RunOptions, RunReport, TestResult, LogLine } from '@/types/qa-runner';
import type { HistoryEntry } from '@/app/api/run/history/route';

type RunStatus = 'idle' | 'running' | 'done' | 'error';
type TestStatus = 'pass' | 'fail' | 'skip' | 'running' | 'pending';
type RecStatus = 'idle' | 'recording' | 'done';
type Filter = 'all' | 'pass' | 'fail' | 'skip';

interface LiveStep { raw: string; failed: boolean }

interface HealProposal {
  original: string;
  healed: string;
  explanation: string;
  testName: string;
}

interface TestState {
  status: TestStatus;
  device: string;
  durationMs?: number;
  result?: TestResult;
  healSuggestion?: { originalStep: string; healedStep: string; explanation: string };
  liveSteps?: LiveStep[];
}

interface RecStep { id: string; text: string }

const TESTING_JOKES: { q: string; a: string }[] = [
  { q: 'Why do testers hate the dark?', a: 'They keep finding bugs in it.' },
  { q: 'A QA engineer walks into a bar.', a: 'Orders 0 beers. 1 beer. -1 beers. 999999 beers. null beers. "asdfjkl". First real customer walks in. Bar bursts into flames.' },
  { q: '"It works on my machine."', a: 'Ship the machine.' },
  { q: '99 bugs in the code…', a: 'Take one down, patch it around. 127 bugs in the code.' },
  { q: 'How many QA engineers does it take to change a light bulb?', a: 'None. They file a ticket: "Darkness detected in production. Expected: light."' },
  { q: 'Writing tests is like flossing:', a: "nobody wants to, but you'll definitely regret skipping it." },
  { q: 'Why do QA engineers make great detectives?', a: 'They always check the edge cases.' },
  { q: 'Testing shows the presence, not the absence of bugs.', a: '— Dijkstra (but at least we caught something)' },
];

const BROWSER_LOADING_MESSAGES = [
  'Starting Playwright…',
  'Launching Chromium…',
  'Opening browser window…',
  'Navigating to your URL…',
  'Waiting for first screenshot…',
];

const RUN_LOADING_MESSAGES = [
  'Starting browser engine…',
  'Launching Playwright…',
  'Spinning up Chromium…',
  'Preparing test environment…',
  'Loading your test files…',
  'Almost ready…',
];

const TYPE_COLORS: Record<string, string> = {
  navigate: 'bg-accent-soft/60 text-accent border-accent/30',
  click:    'bg-accent-soft text-accent border-accent/40',
  fill:     'bg-accent-soft/60 text-accent border-accent/30',
  assert:   'bg-success-soft text-success border-success/40',
  screenshot:'bg-surface-2 text-fg-muted border-border-strong',
  step:     'bg-surface-2 text-fg-subtle border-border-strong',
};

function recStepType(text: string): string {
  const t = text.toLowerCase();
  if (t.includes('navigate')) return 'navigate';
  if (t.includes('click')) return 'click';
  if (t.includes('fill')) return 'fill';
  if (t.includes('assert')) return 'assert';
  if (t.includes('screenshot')) return 'screenshot';
  return 'step';
}

function nowTs(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}.${String(d.getMilliseconds()).padStart(3,'0')}`;
}

function relativeTime(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s/60)}m ago`;
  if (s < 86400) return `${Math.floor(s/3600)}h ago`;
  return `${Math.floor(s/86400)}d ago`;
}

export default function RunPage() {
  const toast = useToast();
  // ── run state ──────────────────────────────────────────────────────────────
  const [runStatus, setRunStatus] = useState<RunStatus>('idle');
  const [runError, setRunError] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [filePath, setFilePath] = useState('qa.md');
  const [logLines, setLogLines] = useState<LogLine[]>([]);
  const [tests, setTests] = useState<Map<string, TestState>>(new Map());
  const [totals, setTotals] = useState({ passed: 0, failed: 0, skipped: 0, total: 0 });
  const [watchMode, setWatchMode] = useState(false);
  const [modalUrl, setModalUrl] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<Filter>('all');
  const [showAIGen, setShowAIGen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [lastOptions, setLastOptions] = useState<RunOptions | null>(null);
  const [healProposal, setHealProposal] = useState<HealProposal | null>(null);
  const [healResponding, setHealResponding] = useState(false);
  const [healAutoSave, setHealAutoSave] = useState(true);
  const [liveScreenshotUrl, setLiveScreenshotUrl] = useState<string | null>(null);

  // ── delight state ─────────────────────────────────────────────────────────
  const [jokeIdx, setJokeIdx] = useState(() => Math.floor(Math.random() * TESTING_JOKES.length));
  const [browserLoadingMsgIdx, setBrowserLoadingMsgIdx] = useState(0);
  const [runLoadingMsgIdx, setRunLoadingMsgIdx] = useState(0);
  const [runLoadingJokeIdx, setRunLoadingJokeIdx] = useState(() => Math.floor(Math.random() * TESTING_JOKES.length));

  // ── layout state ──────────────────────────────────────────────────────────
  const [configCollapsed, setConfigCollapsed] = useState(false);
  const [recorderCollapsed, setRecorderCollapsed] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [browserPx, setBrowserPx] = useState(420);
  const browserPxRef = useRef(420);
  // Whole config column: slim strip at lg+, slide-in drawer below lg
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [configDrawerOpen, setConfigDrawerOpen] = useState(false);

  // Console takes too much of a small screen — start it closed below md
  useEffect(() => {
    if (!window.matchMedia('(min-width: 768px)').matches) setConsoleOpen(false);
  }, []);

  // refs
  const esRef = useRef<EventSource | null>(null);
  // The EventSource's onmessage closure outlives renders — read run id and
  // file path through refs so handlers see CURRENT values, not the ones
  // captured when the handler was created (null/'qa.md' on the first run).
  const runIdRef = useRef<string | null>(null);
  const filePathRef = useRef('qa.md');
  const pendingHealRef = useRef<{ originalStep: string; healedStep: string; explanation: string } | null>(null);
  const autoSaveHealRef = useRef(true);
  const currentRunningKeyRef = useRef<string | null>(null);
  // Whether the run reported a clean completion. A non-zero exit AFTER completion
  // just means some tests failed (expected); a non-zero exit WITHOUT completion
  // means the runner crashed and we must surface it.
  const runCompletedRef = useRef(false);
  // Whether the run reached any terminal state (complete/error/exit). Lets the SSE
  // onerror tell an unexpected disconnect apart from the normal end-of-run close.
  const runSettledRef = useRef(false);

  // ── recorder state ─────────────────────────────────────────────────────────
  const [recStatus, setRecStatus] = useState<RecStatus>('idle');
  const [recUrl, setRecUrl] = useState('http://localhost:3001');
  const [recDisableCors, setRecDisableCors] = useState(true);
  const [recSessionId, setRecSessionId] = useState<string | null>(null);
  const [recSteps, setRecSteps] = useState<RecStep[]>([]);
  const [recContent, setRecContent] = useState<string | null>(null);
  const [recSavePath, setRecSavePath] = useState('recorded.qa.md');
  const [recSaved, setRecSaved] = useState(false);
  const recEsRef = useRef<EventSource | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [recSaveError, setRecSaveError] = useState<string | null>(null);
  const [recCopied, setRecCopied] = useState(false);
  const recStepsRef = useRef<RecStep[]>([]);
  const recBaseUrlRef = useRef('http://localhost:3001');
  const [recScreenshotUrl, setRecScreenshotUrl] = useState<string | null>(null);
  const recImgRef = useRef<HTMLImageElement>(null);
  const recPollingActiveRef = useRef(false);
  const recPollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recSessionIdRef = useRef<string | null>(null);

  // load history on mount
  useEffect(() => {
    fetch('/api/run/history').then(r => r.json()).then((d: { history: HistoryEntry[] }) => {
      setHistory(d.history ?? []);
    }).catch(() => {
      toast.warning('Could not load run history', 'Past runs may not be listed.');
    });
  }, [toast]);

  // Poll recorder screenshots while recording
  useEffect(() => {
    if (recStatus !== 'recording' || !recSessionId) {
      if (recPollingIntervalRef.current) {
        clearInterval(recPollingIntervalRef.current);
        recPollingIntervalRef.current = null;
      }
      return;
    }
    const pollOnce = async (): Promise<void> => {
      if (recPollingActiveRef.current) return;
      recPollingActiveRef.current = true;
      try {
        const res = await fetch('/api/recorder/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: recSessionId, type: 'screenshot' }),
        });
        const data = (await res.json()) as { base64?: string };
        if (data.base64) setRecScreenshotUrl(`data:image/png;base64,${data.base64}`);
      } catch {
        // ignore poll failures
      } finally {
        recPollingActiveRef.current = false;
      }
    };
    recPollingIntervalRef.current = setInterval(() => {
      void pollOnce();
    }, 500);
    return () => {
      if (recPollingIntervalRef.current) {
        clearInterval(recPollingIntervalRef.current);
        recPollingIntervalRef.current = null;
      }
    };
  }, [recStatus, recSessionId]);

  // cycle jokes in empty state
  useEffect(() => {
    const id = setInterval(() => {
      setJokeIdx(i => (i + 1) % TESTING_JOKES.length);
    }, 9000);
    return () => clearInterval(id);
  }, []);

  // cycle browser loading messages while waiting for first screenshot
  useEffect(() => {
    if (recStatus !== 'recording' || recScreenshotUrl) {
      setBrowserLoadingMsgIdx(0);
      return;
    }
    const id = setInterval(() => {
      setBrowserLoadingMsgIdx(i => (i + 1) % BROWSER_LOADING_MESSAGES.length);
    }, 1800);
    return () => clearInterval(id);
  }, [recStatus, recScreenshotUrl]);

  // cycle messages while browser engine is starting (run clicked, no tests yet)
  useEffect(() => {
    if (runStatus !== 'running' || tests.size > 0) {
      setRunLoadingMsgIdx(0);
      return;
    }
    setRunLoadingJokeIdx(Math.floor(Math.random() * TESTING_JOKES.length));
    const id = setInterval(() => {
      setRunLoadingMsgIdx(i => (i + 1) % RUN_LOADING_MESSAGES.length);
    }, 1800);
    return () => clearInterval(id);
  }, [runStatus, tests.size]);

  // flaky test detection
  const flakyTests = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const entry of history) {
      for (const tr of entry.testResults ?? []) {
        if (!map.has(tr.testName)) map.set(tr.testName, new Set());
        map.get(tr.testName)?.add(tr.status);
      }
    }
    return new Set(
      Array.from(map.entries())
        .filter(([, s]) => s.has('pass') && s.has('fail'))
        .map(([name]) => name)
    );
  }, [history]);

  // ── helpers ────────────────────────────────────────────────────────────────
  const resetState = useCallback(() => {
    setLogLines([]);
    setTests(new Map());
    setTotals({ passed: 0, failed: 0, skipped: 0, total: 0 });
    setHealProposal(null);
    setLiveScreenshotUrl(null);
    currentRunningKeyRef.current = null;
    pendingHealRef.current = null;
  }, []);

  const addLog = useCallback((text: string) => {
    setLogLines(l => [...l, { ts: nowTs(), text }]);
  }, []);

  const handleEvent = useCallback((event: SSEEvent) => {
    switch (event.type) {
      case 'run_start':
        setTotals(t => ({ ...t, total: event.testCount }));
        break;

      case 'test_start': {
        const key = `${event.testName}::${event.device}`;
        currentRunningKeyRef.current = key;
        setTests(prev => {
          const next = new Map(prev);
          next.set(key, { status: 'running', device: event.device, liveSteps: [] });
          return next;
        });
        break;
      }

      case 'step_start': {
        const key = currentRunningKeyRef.current;
        if (!key) break;
        const step: LiveStep = { raw: event.stepRaw, failed: false };
        setTests(prev => {
          const next = new Map(prev);
          const entry = next.get(key);
          if (entry) next.set(key, { ...entry, liveSteps: [...(entry.liveSteps ?? []), step] });
          return next;
        });
        break;
      }

      case 'step_fail': {
        const key = currentRunningKeyRef.current;
        if (!key) break;
        setTests(prev => {
          const next = new Map(prev);
          const entry = next.get(key);
          if (entry?.liveSteps?.length) {
            const steps = [...entry.liveSteps];
            steps[steps.length - 1] = { ...steps[steps.length - 1], failed: true };
            next.set(key, { ...entry, liveSteps: steps });
          }
          return next;
        });
        break;
      }

      case 'self_heal':
        pendingHealRef.current = {
          originalStep: event.originalStep,
          healedStep: event.healedStep,
          explanation: event.explanation,
        };
        break;

      case 'test_result': {
        currentRunningKeyRef.current = null;
        const heal = pendingHealRef.current;
        pendingHealRef.current = null;

        // Auto-save healed step to file when the heal passes
        if (heal && event.status === 'pass' && autoSaveHealRef.current) {
          void fetch('/api/heal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              filePath: filePathRef.current,
              originalStep: heal.originalStep,
              healedStep: heal.healedStep,
            }),
          }).then(async (res) => {
            if (!res.ok) {
              const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
              toast.error('Could not save healed step', msg ?? `HTTP ${res.status}`);
              return;
            }
            toast.success('Healed step saved', heal.healedStep);
          }).catch((err: unknown) => {
            toast.error('Could not save healed step', String(err));
          });
        }

        setTests(prev => {
          const next = new Map(prev);
          const key = `${event.testName}::${event.device}`;
          const existing = next.get(key) ?? { status: 'pending', device: event.device };
          next.set(key, {
            ...existing,
            status: event.status,
            device: event.device,
            durationMs: event.durationMs,
            // Keep liveSteps — they remain visible until loadReport swaps in
            // the rich per-step results at run_complete
            ...(heal && !autoSaveHealRef.current ? { healSuggestion: heal } : {}),
          });
          return next;
        });
        setTotals(t => ({
          ...t,
          passed: t.passed + (event.status === 'pass' ? 1 : 0),
          failed: t.failed + (event.status === 'fail' ? 1 : 0),
          skipped: t.skipped + (event.status === 'skip' ? 1 : 0),
        }));
        break;
      }

      case 'run_complete':
        runCompletedRef.current = true;
        runSettledRef.current = true;
        setRunStatus('done');
        if (runIdRef.current) void loadReport(runIdRef.current);
        break;

      case 'run_error':
        runSettledRef.current = true;
        setRunStatus('error');
        setRunError(event.message);
        toast.error('Run failed', event.message);
        break;

      case 'run_exit':
        // 0 = clean finish; non-zero AFTER run_complete just means some tests failed.
        // A non-zero exit WITHOUT a completion means the runner crashed — surface it.
        if (event.code !== 0 && !runCompletedRef.current) {
          runSettledRef.current = true;
          setRunStatus('error');
          setRunError(`The runner exited with code ${event.code}. Check the live log for details.`);
          toast.error('Run did not finish', `Process exited with code ${event.code}. See the live log.`);
        }
        break;

      case 'self_heal_proposed':
        setHealProposal({
          original: event.original,
          healed: event.healed,
          explanation: event.explanation,
          testName: event.testName,
        });
        break;

      case 'live_screenshot': {
        const url = screenshotUrl(event.screenshotPath);
        if (url) setLiveScreenshotUrl(url);
        break;
      }

      case 'watch_trigger':
        resetState();
        setRunError(null);
        runCompletedRef.current = false;
        runSettledRef.current = false;
        setLiveScreenshotUrl(null);
        setRunStatus('running');
        break;

      default:
        break;
    }
  }, [resetState]);

  async function loadReport(id: string) {
    try {
      const res = await fetch(`/api/run/report?runId=${id}`);
      if (!res.ok) {
        toast.warning('Could not load full results', 'The run finished but its detailed report could not be read.');
        return;
      }
      const report = await res.json() as RunReport;
      setTests(prev => {
        const next = new Map(prev);
        for (const suite of report.suites) {
          for (const result of suite.results) {
            const key = `${result.test.name}::${result.device.name}`;
            const existing = next.get(key) ?? { status: result.status, device: result.device.name };
            next.set(key, { ...existing, result, liveSteps: undefined });
          }
        }
        return next;
      });
    } catch (err) {
      toast.warning('Could not load full results', String(err));
    }
  }

  async function saveHistory(id: string, fp: string, report: { totalPassed: number; totalFailed: number; totalSkipped: number; durationMs: number }, testResults: { testName: string; device: string; status: 'pass' | 'fail' | 'skip' }[]) {
    const total = report.totalPassed + report.totalFailed + report.totalSkipped;
    const entry: HistoryEntry = {
      runId: id,
      timestamp: Date.now(),
      filePath: fp,
      passed: report.totalPassed,
      failed: report.totalFailed,
      skipped: report.totalSkipped,
      total,
      durationMs: report.durationMs,
      testResults,
    };
    try {
      await fetch('/api/run/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      });
      setHistory(h => [entry, ...h].slice(0, 50));
    } catch {
      // History is a convenience record; a failure here must not interrupt the run.
      toast.warning('Run history not saved', 'This run will not appear in the history list.');
    }
  }

  async function handleStop() {
    if (!runId) return;
    runSettledRef.current = true;
    esRef.current?.close();
    try {
      const res = await fetch('/api/run/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId }),
      });
      if (!res.ok) {
        const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
        toast.warning('Stop may not have worked', msg ?? `HTTP ${res.status}`);
      }
    } catch (err) {
      toast.warning('Stop may not have worked', String(err));
    }
    setRunStatus('idle');
  }

  async function handleHealProposalResponse(action: 'approve' | 'deny') {
    if (!runId) return;
    setHealResponding(true);
    // Snapshot the auto-save preference so the test_result handler can use it
    autoSaveHealRef.current = action === 'approve' && healAutoSave;
    try {
      const res = await fetch('/api/run/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId, action }),
      });
      if (!res.ok) {
        const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
        toast.error('Could not send your response to the run', msg ?? `HTTP ${res.status}`);
      }
    } catch (err) {
      toast.error('Could not send your response to the run', String(err));
    }
    setHealProposal(null);
    setHealResponding(false);
  }

  async function handleHealApprove(testKey: string, original: string, healed: string) {
    try {
      const res = await fetch('/api/heal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath, originalStep: original, healedStep: healed }),
      });
      if (!res.ok) {
        const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
        toast.error('Could not apply the healed step', msg ?? `HTTP ${res.status}`);
        return;
      }
      toast.success('Healed step applied', healed);
    } catch (err) {
      toast.error('Could not apply the healed step', String(err));
      return;
    }
    setTests(prev => {
      const next = new Map(prev);
      const entry = next.get(testKey);
      if (entry) next.set(testKey, { ...entry, healSuggestion: undefined });
      return next;
    });
  }

  function handleHealReject(testKey: string) {
    setTests(prev => {
      const next = new Map(prev);
      const entry = next.get(testKey);
      if (entry) next.set(testKey, { ...entry, healSuggestion: undefined });
      return next;
    });
  }

  const handleStartWithLog = useCallback(async (fp: string, options: RunOptions) => {
    resetState();
    setRunError(null);
    runCompletedRef.current = false;
    runSettledRef.current = false;
    setFilePath(fp);
    filePathRef.current = fp;
    setRunStatus('running');
    setLastOptions(options);

    let res: Response;
    try {
      res = await fetch('/api/run/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: fp, options }),
      });
    } catch (err) {
      setRunStatus('error');
      setRunError(`Could not reach the server: ${String(err)}`);
      toast.error('Could not start run', 'The local server is unreachable. Is `qa-runner ui` still running?');
      return;
    }

    if (!res.ok) {
      const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
      setRunStatus('error');
      setRunError(msg ?? `Server returned HTTP ${res.status}`);
      toast.error('Could not start run', msg ?? `HTTP ${res.status}`);
      return;
    }

    const { runId: id } = await res.json() as { runId: string };
    setRunId(id);
    runIdRef.current = id;

    const es = new EventSource(`/api/run/stream?runId=${id}`);
    esRef.current = es;

    const testResultsBuffer: { testName: string; device: string; status: 'pass' | 'fail' | 'skip' }[] = [];
    let runCompleteEvent: { totalPassed: number; totalFailed: number; totalSkipped: number; durationMs: number } | null = null;

    es.onmessage = (e) => {
      const event = JSON.parse(e.data as string) as SSEEvent;
      handleEvent(event);

      if (event.type === 'test_start') {
        addLog(`  » [${event.device}] ${event.testName}`);
      } else if (event.type === 'step_start') {
        addLog(`    → ${event.stepRaw}`);
      } else if (event.type === 'claude_response') {
        addLog(`    [${event.source}] ${event.excerpt}`);
      } else if (event.type === 'step_fail') {
        addLog(`    ✗ FAILED: ${event.error}`);
      } else if (event.type === 'self_heal_proposed') {
        addLog(`  ⏳ Self-heal proposed: "${event.original}" → "${event.healed}" — awaiting approval`);
      } else if (event.type === 'self_heal') {
        addLog(`  ⚡ Self-heal: "${event.originalStep}" → "${event.healedStep}"`);
      } else if (event.type === 'test_result') {
        const icon = event.status === 'pass' ? '✓' : event.status === 'fail' ? '✗' : '—';
        addLog(`  ${icon} [${event.device}] ${event.testName} (${event.durationMs}ms)`);
        testResultsBuffer.push({ testName: event.testName, device: event.device, status: event.status });
      } else if (event.type === 'run_complete') {
        runCompleteEvent = event;
        addLog(`\nResults: ${event.totalPassed} passed, ${event.totalFailed} failed, ${event.totalSkipped} skipped`);
        if (runCompleteEvent) void saveHistory(id, fp, runCompleteEvent, testResultsBuffer);
      } else if (event.type === 'watch_trigger') {
        setLogLines([{ ts: nowTs(), text: `[watch] Re-running: ${event.changedFile}` }]);
      }
    };

    es.onerror = () => {
      es.close();
      // Only an unexpected drop is an error; the stream also closes normally once a
      // run reaches a terminal state, which runSettledRef lets us ignore.
      if (!runSettledRef.current) {
        runSettledRef.current = true;
        setRunStatus(s => (s === 'running' ? 'error' : s));
        setRunError('Lost connection to the run. The process may have crashed — check the live log.');
        toast.error('Run interrupted', 'Lost connection to the running test. Check the live log for details.');
      }
    };
  }, [handleEvent, resetState, addLog, toast]);

  function handleRetry(fp: string, opts: RunOptions | null) {
    void handleStartWithLog(fp, opts ?? { engine: 'playwright', devices: 'desktop', headless: true, disableCors: true, visual: false, heal: true, watch: false, env: '.env' });
  }

  // ── recorder ───────────────────────────────────────────────────────────────
  function buildRecContent(currentSteps: RecStep[]): string {
    const stepLines = currentSteps.map(s => s.text).join('\n');
    return `---\nsuite: Recorded Session\nbase_url: ${recBaseUrlRef.current}\ntags: [recorded]\n---\n\n## Test: Recorded Flow\npriority: medium\n\n${stepLines}\n- Screenshot: end-state\n`;
  }

  async function handleRecordStart() {
    setRecSteps([]);
    recStepsRef.current = [];
    setRecContent(null);
    setRecSaved(false);
    setRecSaveError(null);
    setRecScreenshotUrl(null);
    setRecStatus('recording');
    recBaseUrlRef.current = recUrl;
    let res: Response;
    try {
      res = await fetch('/api/recorder/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl: recUrl, disableCors: recDisableCors }),
      });
    } catch (err) {
      setRecStatus('idle');
      toast.error('Could not start the recorder', String(err));
      return;
    }
    if (!res.ok) {
      const msg = await res.json().then((b: { error?: string }) => b.error).catch(() => null);
      setRecStatus('idle');
      toast.error('Could not start the recorder', msg ?? `HTTP ${res.status}`);
      return;
    }
    const { sessionId: id } = await res.json() as { sessionId: string };
    setRecSessionId(id);
    recSessionIdRef.current = id;
    const es = new EventSource(`/api/recorder/stream?sessionId=${id}`);
    recEsRef.current = es;
    es.onmessage = (e) => {
      const event = JSON.parse(e.data as string) as SSEEvent;
      if (event.type === 'recorder_step') {
        const step: RecStep = { id: `${Date.now()}-${Math.random()}`, text: event.stepMarkdown };
        setRecSteps(s => {
          const next = [...s, step];
          recStepsRef.current = next;
          return next;
        });
      } else if (event.type === 'recorder_done') {
        setRecContent(event.content);
        setRecStatus('done');
        es.close();
      }
    };
    es.onerror = () => {
      es.close();
      setRecContent(c => c ?? buildRecContent(recStepsRef.current));
      setRecStatus(s => s === 'recording' ? 'done' : s);
    };
  }

  async function handleRecordStop() {
    if (!recSessionId) return;
    // Send stop first — bridge emits recorder_done through SSE before exiting
    await fetch('/api/recorder/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: recSessionId }),
    });
    // Fallback: if recorder_done not received within 1.5s, build from steps
    if (recEsRef.current?.readyState !== EventSource.CLOSED) {
      setTimeout(() => {
        recEsRef.current?.close();
        setRecContent(c => c ?? buildRecContent(recStepsRef.current));
        setRecStatus(s => s === 'recording' ? 'done' : s);
      }, 1500);
    }
  }

  async function handleRecordSave() {
    if (!recContent) return;
    setRecSaveError(null);
    setRecSaved(false);
    try {
      const res = await fetch('/api/files', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: recSavePath, content: recContent }),
      });
      if (!res.ok) {
        const body = await res.json() as { error?: string };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      setRecSaved(true);
      setTimeout(() => setRecSaved(false), 3000);
    } catch (err) {
      setRecSaveError(String(err));
    }
  }

  function handleRecCopy() {
    if (!recContent) return;
    const fallback = () => {
      const el = document.createElement('textarea');
      el.value = recContent;
      el.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    };
    if (navigator.clipboard) {
      navigator.clipboard.writeText(recContent).catch(fallback);
    } else {
      fallback();
    }
    setRecCopied(true);
    setTimeout(() => setRecCopied(false), 2000);
  }

  const REC_SPECIAL_KEYS: Record<string, string> = {
    Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', Tab: 'Tab',
    Escape: 'Escape', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
    ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown',
    Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  };

  async function handleRecImgClick(e: MouseEvent<HTMLImageElement>) {
    const sid = recSessionIdRef.current;
    if (!sid || !recImgRef.current) return;
    const rect = recImgRef.current.getBoundingClientRect();
    const vpX = Math.round(((e.clientX - rect.left) / recImgRef.current.clientWidth) * 1280);
    const vpY = Math.round(((e.clientY - rect.top) / recImgRef.current.clientHeight) * 800);
    try {
      await fetch('/api/recorder/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sid, type: 'click', x: vpX, y: vpY }),
      });
      recImgRef.current?.focus();
    } catch { /* ignore */ }
  }

  function handleRecKeyDown(e: React.KeyboardEvent<HTMLImageElement>) {
    const sid = recSessionIdRef.current;
    if (!sid || recStatus !== 'recording') return;
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.key.length === 1) {
      void fetch('/api/recorder/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sid, type: 'type', text: e.key }),
      });
    } else {
      const pw = REC_SPECIAL_KEYS[e.key];
      if (pw) {
        void fetch('/api/recorder/interact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: sid, type: 'key', key: pw }),
        });
      }
    }
  }

  function handleRecPaste(e: React.ClipboardEvent<HTMLImageElement>) {
    const sid = recSessionIdRef.current;
    if (!sid || recStatus !== 'recording') return;
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    if (text) {
      void fetch('/api/recorder/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sid, type: 'type', text }),
      });
    }
  }

  // drag-to-reorder recorder steps
  function handleDragStart(i: number) { setDragIdx(i); }
  function handleDragOver(e: React.DragEvent, i: number) {
    e.preventDefault();
    if (dragIdx === null || dragIdx === i) return;
    setRecSteps(steps => {
      const next = [...steps];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(i, 0, moved);
      return next;
    });
    setDragIdx(i);
  }
  function handleDrop() { setDragIdx(null); }

  function insertAssertAt(i: number) {
    setRecSteps(steps => {
      const next = [...steps];
      next.splice(i + 1, 0, { id: `assert-${Date.now()}`, text: '- Assert: ' });
      return next;
    });
  }

  // ── browser panel drag-resize ──────────────────────────────────────────────
  function handleDividerMouseDown(e: React.MouseEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = browserPxRef.current;
    function onMouseMove(ev: globalThis.MouseEvent) {
      const next = Math.max(280, Math.min(900, startWidth + ev.clientX - startX));
      browserPxRef.current = next;
      setBrowserPx(next);
    }
    function onMouseUp() {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    }
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  // ── derived ────────────────────────────────────────────────────────────────
  const { passed: passedCount, failed: failedCount, skipped: skippedCount, total: totalCount } = totals;
  const testEntries = Array.from(tests.entries());
  const filteredEntries = testEntries.filter(([, s]) => {
    if (filterStatus === 'all') return true;
    if (filterStatus === 'fail') return s.status === 'fail';
    if (filterStatus === 'pass') return s.status === 'pass';
    if (filterStatus === 'skip') return s.status === 'skip';
    return true;
  });
  const showRecorder = recStatus !== 'idle';

  return (
    <div className="flex flex-col lg:flex-row gap-3 lg:gap-4 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden p-3 lg:p-4">
      {/* ── Mobile/tablet toolbar (config drawer trigger) ── */}
      <div className="lg:hidden shrink-0 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setConfigDrawerOpen(true)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border-strong text-fg-muted hover:text-fg hover:border-accent text-sm font-medium transition-colors"
        >
          ⚙ Config
        </button>
        {runStatus === 'running' && (
          <span className="flex items-center gap-1.5 text-xs text-accent">
            <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
            running
          </span>
        )}
        {totalCount > 0 && (
          <span className="ml-auto text-xs text-fg-subtle font-mono">
            <span className="inline-flex items-center gap-0.5 text-success">{passedCount}<CircleCheckIcon /></span>{' '}
            <span className="inline-flex items-center gap-0.5 text-danger">{failedCount}<CircleXIcon /></span>
          </span>
        )}
      </div>

      {/* Backdrop for the config drawer (below lg) */}
      {configDrawerOpen && (
        <button
          type="button"
          aria-label="Close configuration"
          onClick={() => setConfigDrawerOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-black/50 animate-fade-in motion-reduce:animate-none"
        />
      )}

      {/* ── Left sidebar: static column at lg+, slide-in drawer below ── */}
      <div
        className={`flex flex-col min-h-0
          max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:w-80 max-lg:max-w-[85vw]
          max-lg:bg-app max-lg:border-r max-lg:border-border max-lg:p-3
          max-lg:transition-transform max-lg:duration-200 max-lg:ease-premium motion-reduce:max-lg:transition-none
          ${configDrawerOpen ? 'max-lg:translate-x-0' : 'max-lg:-translate-x-full'}
          lg:shrink-0 lg:transition-[width] lg:duration-200 lg:ease-premium
          ${sidebarCollapsed ? 'lg:w-11' : 'lg:w-72'}`}
      >
        {/* Collapsed strip (lg+ only) */}
        <button
          type="button"
          onClick={() => setSidebarCollapsed(false)}
          title="Expand panel"
          className={`hidden ${sidebarCollapsed ? 'lg:flex' : 'lg:hidden'} flex-col items-center gap-3 py-3 h-full rounded-xl border border-border bg-surface text-fg-subtle hover:text-fg hover:border-accent/50 transition-colors`}
        >
          <span className="text-sm">⟩</span>
          <span className="text-caption font-mono uppercase tracking-widest [writing-mode:vertical-rl]">
            Config
          </span>
        </button>

        <div
          className={`flex flex-col gap-3 overflow-y-auto premium-scroll flex-1 min-h-0 ${
            sidebarCollapsed ? 'lg:hidden' : ''
          }`}
        >
          {/* Panel header: collapse (lg) / close drawer (below lg) */}
          <div className="flex items-center justify-end -mb-2">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              title="Collapse panel"
              className="hidden lg:block text-[10px] text-fg-subtle hover:text-fg-muted transition-colors px-1.5 py-0.5"
            >
              ⟨ hide
            </button>
            <button
              type="button"
              onClick={() => setConfigDrawerOpen(false)}
              title="Close"
              className="lg:hidden text-fg-subtle hover:text-fg-muted transition-colors px-1.5 py-0.5 text-sm"
            >
              ✕
            </button>
          </div>
        <RunPanel
          onStart={handleStartWithLog}
          onStop={handleStop}
          status={runStatus}
          watchMode={watchMode}
          onWatchToggle={setWatchMode}
          collapsed={configCollapsed}
          onCollapse={() => setConfigCollapsed(v => !v)}
        />

        {/* Recorder — collapsible */}
        <div className="bg-surface border border-border rounded-xl overflow-hidden shadow-subtle">
          <button
            onClick={() => setRecorderCollapsed(v => !v)}
            className="w-full flex items-center justify-between px-4 py-3 hover:bg-surface-2/40 transition-colors"
          >
            <span className="text-xs font-serif font-semibold text-fg tracking-tight">Recorder</span>
            <span className="flex items-center gap-2">
              {recStatus === 'recording' && (
                <span className="flex items-center gap-1.5 text-xs text-danger">
                  <span className="w-1.5 h-1.5 rounded-full bg-danger animate-ping" />
                  {recSteps.length} steps
                </span>
              )}
              <span
                className={`text-fg-subtle text-xs transition-transform duration-200 ease-out ${
                  recorderCollapsed ? '-rotate-90' : ''
                }`}
              >
                ▾
              </span>
            </span>
          </button>
          <div
            className={`grid transition-[grid-template-rows] duration-200 ease-out ${
              recorderCollapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'
            }`}
          >
            <div className="overflow-hidden min-h-0">
              <div className="px-4 pb-4 pt-1 space-y-3 border-t border-border/50">
                <input
                  type="url"
                  className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-2 focus:outline-none focus:border-accent font-mono"
                  value={recUrl}
                  onChange={e => setRecUrl(e.target.value)}
                  placeholder="http://localhost:3001"
                  disabled={recStatus === 'recording'}
                />
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input type="checkbox" className="w-3.5 h-3.5 rounded accent-accent"
                    checked={recDisableCors} onChange={e => setRecDisableCors(e.target.checked)}
                    disabled={recStatus === 'recording'} />
                  <span className="text-sm text-fg-muted">Disable CORS</span>
                </label>
                {recStatus === 'idle' && (
                  <button onClick={handleRecordStart}
                    className="w-full py-2 rounded-lg border border-border-strong hover:border-accent text-fg-muted hover:text-accent text-sm font-medium transition-colors">
                    ⏺ Start Recording
                  </button>
                )}
                {recStatus === 'recording' && (
                  <button onClick={handleRecordStop}
                    className="w-full py-2 rounded-lg bg-danger-soft hover:bg-danger/20 border border-danger/40 text-danger text-sm font-medium transition-colors">
                    ■ Stop Recording
                  </button>
                )}
                {recStatus === 'done' && (
                  <div className="space-y-2">
                    {recSaveError && <p className="text-danger text-xs break-words">{recSaveError}</p>}
                    <input type="text"
                      className="w-full bg-surface-2 border border-border-strong text-fg text-sm rounded px-3 py-2 focus:outline-none focus:border-accent font-mono"
                      value={recSavePath} onChange={e => { setRecSavePath(e.target.value); setRecSaved(false); }} placeholder="recorded.qa.md" />
                    <div className="flex gap-2">
                      <button onClick={handleRecordSave}
                        className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-colors ${recSaved ? 'bg-success-soft border border-success/40 text-success' : 'bg-accent hover:bg-accent-hover text-white'}`}>
                        {recSaved ? <><CircleCheckIcon /> Saved</> : 'Save'}
                      </button>
                      <button onClick={() => { setRecStatus('idle'); setRecSteps([]); recStepsRef.current = []; setRecContent(null); setRecSaved(false); setRecSaveError(null); setRecScreenshotUrl(null); recSessionIdRef.current = null; }}
                        className="px-3 py-2 rounded-lg border border-border-strong hover:border-border-strong text-fg-subtle hover:text-fg-muted text-sm transition-colors" title="Record again">
                        ↺
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Progress */}
        {totalCount > 0 && (
          <div className="bg-surface border border-border rounded-xl p-4 shadow-subtle">
            <ProgressBar passed={passedCount} failed={failedCount} skipped={skippedCount} total={totalCount} />
          </div>
        )}
        {runStatus === 'done' && totalCount > 0 && (
          <div className={`rounded-xl border border-t-2 p-4 text-sm font-semibold flex items-center gap-2.5 shadow-soft motion-reduce:animate-none ${
            failedCount === 0
              ? 'bg-success-soft border-success/40 border-t-success text-success animate-glow-green'
              : 'bg-danger-soft border-danger/40 border-t-danger text-danger animate-glow-red'
          }`}>
            <span className="text-lg leading-none">{failedCount === 0 ? <CircleCheckIcon /> : <CircleXIcon />}</span>
            <span className="font-serif tracking-tight">{failedCount === 0 ? 'All tests passed' : `${failedCount} test${failedCount !== 1 ? 's' : ''} failed`}</span>
          </div>
        )}
        {runStatus === 'error' && (
          <div className="rounded-xl border border-danger/40 bg-danger-soft p-4 text-sm text-danger flex items-start gap-2.5">
            <span className="text-base leading-none mt-0.5"><CircleXIcon /></span>
            <div className="min-w-0">
              <p className="font-semibold">Run failed</p>
              <p className="mt-0.5 break-words opacity-90">
                {runError ?? 'Check that the test file path is correct and the CLI is working. See the live log for details.'}
              </p>
            </div>
          </div>
        )}

        {/* History */}
        <div className="bg-surface border border-border rounded-xl overflow-hidden shadow-subtle">
          <button
            onClick={() => setShowHistory(v => !v)}
            className="w-full flex items-center justify-between px-4 py-3 hover:bg-surface-2/40 transition-colors"
          >
            <span className="text-xs font-serif font-semibold text-fg tracking-tight">Run History</span>
            <span className="flex items-center gap-1.5">
              {history.length > 0 && <span className="text-fg-subtle font-mono normal-case text-[10px] bg-surface-2 px-1.5 py-0.5 rounded">{history.length}</span>}
              <span className="text-fg-subtle">{showHistory ? '▲' : '▼'}</span>
            </span>
          </button>
          {showHistory && (
            <div className="border-t border-border max-h-64 overflow-y-auto log-scroll">
              {history.length === 0 ? (
                <div className="p-4 text-xs text-fg-subtle">No runs yet</div>
              ) : history.map(entry => (
                <div key={entry.runId} className="px-3 py-2.5 border-b border-border/50 last:border-0 hover:bg-surface-2/30 hover:pl-4 transition-all ease-premium">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-fg-muted font-mono truncate max-w-[120px]">{entry.filePath}</span>
                    <span className="text-xs text-fg-subtle">{relativeTime(entry.timestamp)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-0.5 text-success">{entry.passed}<CircleCheckIcon /></span>
                    <span className="inline-flex items-center gap-0.5 text-danger">{entry.failed}<CircleXIcon /></span>
                    {entry.skipped > 0 && <span className="text-fg-subtle">{entry.skipped}—</span>}
                    <span className="text-fg-subtle ml-auto">{(entry.durationMs / 1000).toFixed(1)}s</span>
                  </div>
                  {/* mini bar */}
                  {entry.total > 0 && (
                    <div className="mt-1.5 flex h-1 rounded overflow-hidden bg-surface-2">
                      {entry.passed > 0 && <div className="bg-success" style={{ width: `${(entry.passed/entry.total)*100}%` }} />}
                      {entry.failed > 0 && <div className="bg-danger" style={{ width: `${(entry.failed/entry.total)*100}%` }} />}
                      {entry.skipped > 0 && <div className="bg-warning" style={{ width: `${(entry.skipped/entry.total)*100}%` }} />}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        </div>
      </div>

      {/* ── Right panel ── */}
      <div className="flex-1 flex flex-col lg:overflow-hidden min-h-0">

        {/* Main content row: sticky browser + scrollable content */}
        <div className="flex-1 flex flex-col lg:flex-row lg:overflow-hidden min-h-0">

          {/* Browser column — sticky, never scrolls, only shown when screenshot available */}
          {liveScreenshotUrl && !showRecorder && (
            <>
              <div
                className="shrink-0 flex flex-col overflow-hidden bg-surface border-b lg:border-b-0 lg:border-r border-border
                  w-full h-64 md:h-80 lg:h-auto lg:w-[var(--browser-w)] lg:max-w-[60%]"
                style={{ '--browser-w': `${browserPx}px` } as React.CSSProperties}
              >
                {/* Browser chrome */}
                <div className="shrink-0 px-3 py-2 border-b border-border flex items-center gap-2 bg-surface-2/30">
                  <div className="flex gap-1">
                    <span className={`w-2.5 h-2.5 rounded-full ${runStatus === 'running' ? 'bg-danger/70' : 'bg-fg-subtle/20'}`} />
                    <span className={`w-2.5 h-2.5 rounded-full ${runStatus === 'running' ? 'bg-warning/70' : 'bg-fg-subtle/20'}`} />
                    <span className={`w-2.5 h-2.5 rounded-full ${runStatus === 'running' ? 'bg-success/70' : 'bg-fg-subtle/20'}`} />
                  </div>
                  <span className="text-xs text-fg-subtle font-serif font-medium ml-1">
                    {runStatus === 'running' ? 'Live Browser' : 'Final State'}
                  </span>
                  {runStatus === 'running' ? (
                    <span className="ml-auto flex items-center gap-1.5 text-[10px] text-accent">
                      <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                      streaming
                    </span>
                  ) : (
                    <button
                      onClick={() => setModalUrl(liveScreenshotUrl)}
                      className="ml-auto text-[10px] text-fg-subtle hover:text-fg-muted transition-colors"
                      title="Open fullscreen"
                    >
                      ⤢
                    </button>
                  )}
                </div>
                {/* Viewport */}
                <div className="flex-1 overflow-hidden bg-black/20 flex items-start justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    key={liveScreenshotUrl}
                    src={liveScreenshotUrl}
                    alt="Live browser"
                    className="w-full object-contain select-none cursor-pointer"
                    draggable={false}
                    onClick={() => setModalUrl(liveScreenshotUrl)}
                  />
                </div>
              </div>

              {/* Drag-resize handle (desktop only — width is breakpoint-driven below lg) */}
              <div
                className="hidden lg:block w-1 shrink-0 cursor-col-resize hover:bg-accent/50 active:bg-accent/70 transition-colors relative group"
                onMouseDown={handleDividerMouseDown}
              >
                <div className="absolute inset-y-0 -left-1 -right-1" />
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-0.5 h-10 rounded-full bg-border group-hover:bg-accent/60 transition-colors" />
              </div>
            </>
          )}

          {/* Content column */}
          <div className="flex-1 flex flex-col lg:overflow-hidden min-h-0 max-lg:min-h-[50dvh]">

            {/* Heal approval modal overlay */}
            {healProposal && (
              <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8 animate-fade-in">
                <div className="bg-surface border border-border rounded-2xl shadow-pop max-w-lg w-full p-0 overflow-hidden" onClick={e => e.stopPropagation()}>
                  <div className="px-6 py-5 border-b border-border bg-warning-soft/60">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-warning-soft border border-warning/40 flex items-center justify-center text-lg">
                        <span className="text-warning">⚡</span>
                      </div>
                      <div>
                        <h3 className="text-fg font-serif font-semibold text-base tracking-tight">Self-Heal Permission Required</h3>
                        <p className="text-fg-subtle text-xs mt-0.5">A fix has been identified for <span className="text-fg-muted font-mono">{healProposal.testName}</span></p>
                      </div>
                    </div>
                  </div>
                  <div className="px-6 py-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-lg bg-danger-soft border border-danger/30 p-3">
                        <div className="text-danger text-[10px] mb-2 font-semibold uppercase tracking-wider">Original (failed)</div>
                        <code className="text-danger text-xs font-mono leading-relaxed break-words">{healProposal.original}</code>
                      </div>
                      <div className="rounded-lg bg-success-soft border border-success/30 p-3">
                        <div className="text-success text-[10px] mb-2 font-semibold uppercase tracking-wider">Proposed fix</div>
                        <code className="text-success text-xs font-mono leading-relaxed break-words">{healProposal.healed}</code>
                      </div>
                    </div>
                    <p className="text-fg-muted text-xs leading-relaxed">{healProposal.explanation}</p>
                  </div>
                  <div className="px-6 py-4 border-t border-border flex items-center gap-3 bg-surface-2/30">
                    <label className="flex items-center gap-2 cursor-pointer flex-1 group">
                      <input
                        type="checkbox"
                        className="w-3.5 h-3.5 rounded accent-success"
                        checked={healAutoSave}
                        onChange={(e) => setHealAutoSave(e.target.checked)}
                      />
                      <span className="text-xs text-fg-muted group-hover:text-fg transition-colors">Save to file if successful</span>
                    </label>
                    <button
                      onClick={() => void handleHealProposalResponse('deny')}
                      disabled={healResponding}
                      className="px-4 py-2 rounded-lg border border-border-strong text-fg-muted text-sm font-medium hover:bg-surface-2 transition-colors disabled:opacity-50"
                    >
                      Deny
                    </button>
                    <button
                      onClick={() => void handleHealProposalResponse('approve')}
                      disabled={healResponding}
                      className="px-5 py-2 rounded-lg bg-success hover:bg-success/85 text-white text-sm font-semibold transition-colors disabled:opacity-50 flex items-center gap-2"
                    >
                      {healResponding ? (
                        <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <span>⚡</span>
                      )}
                      Approve Heal
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showRecorder ? (
              /* Recorder: full-height browser + steps panel */
              <div className="flex-1 lg:overflow-hidden p-3">
                <div className="flex flex-col md:flex-row gap-3 h-full min-h-0">
                  {/* Live browser screenshot */}
                  <div className="flex-1 bg-surface border border-border rounded-lg overflow-hidden flex flex-col min-w-0">
                    <div className="shrink-0 px-3 py-2 border-b border-border flex items-center gap-2">
                      <span className="text-xs text-fg-subtle font-medium">Browser</span>
                      {recStatus === 'recording' && <span className="text-xs text-fg-subtle">— click to record · click input then type</span>}
                    </div>
                    <div className="flex-1 overflow-auto flex items-start justify-center bg-black/30">
                      {!recScreenshotUrl ? (
                        <div className="flex flex-col items-center justify-center w-full h-full gap-3 text-fg-subtle text-xs font-mono">
                          {recStatus === 'recording' ? (
                            <>
                              <span className="w-5 h-5 border-2 border-fg-subtle/20 border-t-accent rounded-full animate-spin" />
                              <span className="text-accent/70 transition-all duration-500">{BROWSER_LOADING_MESSAGES[browserLoadingMsgIdx]}</span>
                            </>
                          ) : (
                            <span>No preview</span>
                          )}
                        </div>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          ref={recImgRef}
                          src={recScreenshotUrl}
                          alt="Browser"
                          tabIndex={recStatus === 'recording' ? 0 : -1}
                          className={`max-w-full object-contain select-none outline-none ${recStatus === 'recording' ? 'cursor-pointer focus:ring-2 focus:ring-accent' : 'cursor-default'}`}
                          onClick={e => void handleRecImgClick(e)}
                          onKeyDown={handleRecKeyDown}
                          onPaste={handleRecPaste}
                          draggable={false}
                        />
                      )}
                    </div>
                  </div>

                  {/* Steps + generated content */}
                  <div className="w-full md:w-72 md:shrink-0 max-h-[45dvh] md:max-h-none bg-surface border border-border rounded-lg flex flex-col overflow-hidden">
                    <div className="shrink-0 px-4 py-3 border-b border-border flex items-center justify-between">
                      <span className="text-sm font-medium text-fg-muted">Recorded steps</span>
                      <span className="text-xs text-fg-subtle">{recSteps.length}</span>
                    </div>
                    <div className="flex-1 overflow-y-auto log-scroll">
                      {recSteps.length === 0 ? (
                        <div className="p-6 text-center text-fg-subtle text-xs font-mono space-y-3">
                          <p>Click in the browser to capture steps…</p>
                          <p className="text-fg-subtle/40 text-[10px] italic leading-relaxed">
                            "QA: the art of finding what developers<br />swore was impossible to break."
                          </p>
                        </div>
                      ) : (
                        <div className="p-3 space-y-0.5">
                          {recSteps.map((step, i) => (
                            <div key={step.id}>
                              <div
                                draggable
                                onDragStart={() => handleDragStart(i)}
                                onDragOver={e => handleDragOver(e, i)}
                                onDrop={handleDrop}
                                className={`flex items-center gap-2 group rounded px-2 py-1.5 ${dragIdx === i ? 'bg-accent-soft/60' : 'hover:bg-surface-2/60'}`}
                              >
                                <span className="text-fg-subtle cursor-grab active:cursor-grabbing text-sm select-none">⠿</span>
                                <span className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded border font-semibold uppercase tracking-wide ${TYPE_COLORS[recStepType(step.text)]}`}>
                                  {recStepType(step.text)}
                                </span>
                                <input
                                  className="flex-1 bg-transparent font-mono text-xs text-fg-muted focus:outline-none focus:bg-surface-2 rounded px-1 py-0.5 min-w-0"
                                  value={step.text}
                                  onChange={e => setRecSteps(steps => steps.map((s, j) => j === i ? { ...s, text: e.target.value } : s))}
                                />
                                <button
                                  onClick={() => setRecSteps(steps => steps.filter((_, j) => j !== i))}
                                  className="opacity-0 group-hover:opacity-100 text-fg-subtle hover:text-danger transition-all text-xs px-1 shrink-0"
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
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Editable generated content */}
                    {recContent !== null && (
                      <div className="shrink-0 border-t border-border flex flex-col">
                        <div className="px-3 py-2 flex items-center gap-1.5">
                          <span className="text-xs text-fg-subtle font-medium">Generated .qa.md</span>
                          <span className="text-xs text-fg-subtle">· editable</span>
                          <button
                            onClick={() => setRecContent(buildRecContent(recStepsRef.current))}
                            className="ml-auto text-[10px] text-fg-subtle hover:text-accent transition-colors"
                            title="Regenerate from current step list"
                          >
                            ↻ sync
                          </button>
                        </div>
                        <textarea
                          className="w-full px-3 pb-2 font-mono text-xs text-fg-muted bg-transparent resize-none focus:outline-none max-h-40 overflow-y-auto"
                          rows={7}
                          value={recContent}
                          onChange={e => { setRecContent(e.target.value); setRecSaved(false); }}
                          spellCheck={false}
                        />
                        <div className="px-3 pb-2">
                          <button
                            onClick={handleRecCopy}
                            className={`w-full py-1 rounded text-xs font-medium transition-colors ${
                              recCopied
                                ? 'bg-success-soft text-success'
                                : 'bg-surface-2 hover:bg-surface-3 text-fg-muted border border-border-strong'
                            }`}
                          >
                            {recCopied ? <><CircleCheckIcon /> Copied</> : '⎘ Copy — paste into qa.md'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Filter tabs + AI generate button — sticky top bar */}
                {(testEntries.length > 0 || (runStatus !== 'idle' && tests.size > 0)) && (
                  <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-border/40 bg-app z-10">
                    <FilterTabs
                      filter={filterStatus}
                      counts={{ total: totalCount, passed: passedCount, failed: failedCount, skipped: skippedCount }}
                      onChange={setFilterStatus}
                    />
                    <button
                      onClick={() => setShowAIGen(true)}
                      className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium text-accent hover:text-accent border border-accent/50 hover:border-accent bg-accent-soft/40 hover:bg-accent-soft/70 transition-colors"
                    >
                      ✨ Generate Test
                    </button>
                  </div>
                )}

                {/* Scrollable test cards */}
                <div className="flex-1 overflow-y-auto premium-scroll pb-3 px-1 pt-2">
                  {/* Idle empty state */}
                  {testEntries.length === 0 && runStatus === 'idle' && (
                    <div className="flex flex-col items-center justify-center h-full text-fg-subtle gap-5 animate-fade-in">
                      <div className="text-6xl opacity-20">▶</div>
                      <p className="text-base font-serif tracking-tight">Select a test file and click <span className="text-accent font-semibold">Run Tests</span></p>
                      <button
                        onClick={() => setShowAIGen(true)}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-accent-soft/60 hover:bg-accent-soft border border-accent/40 text-accent text-sm font-medium transition-colors"
                      >
                        ✨ Generate a test with AI
                      </button>
                      <div className="mt-6 max-w-md text-center space-y-1.5 border border-border/30 rounded-lg px-6 py-4 bg-surface/40">
                        <p className="text-[11px] text-fg-subtle/80 font-mono">{TESTING_JOKES[jokeIdx].q}</p>
                        <p className="text-[11px] text-fg-subtle font-mono italic">{TESTING_JOKES[jokeIdx].a}</p>
                      </div>
                    </div>
                  )}

                  {/* Engine startup loading state */}
                  {testEntries.length === 0 && runStatus === 'running' && (
                    <div className="flex flex-col items-center justify-center h-full text-fg-subtle gap-5 animate-fade-in">
                      <span className="w-8 h-8 border-2 border-fg-subtle/20 border-t-accent rounded-full animate-spin" />
                      <div className="text-center space-y-1">
                        <p className="text-sm text-accent/80 font-mono transition-all duration-500">{RUN_LOADING_MESSAGES[runLoadingMsgIdx]}</p>
                        <p className="text-xs text-fg-subtle/50 font-mono">this takes a few seconds on first run</p>
                      </div>
                      <div className="mt-4 max-w-md text-center space-y-1.5 border border-border/30 rounded-lg px-6 py-4 bg-surface/40">
                        <p className="text-[11px] text-fg-subtle/80 font-mono">{TESTING_JOKES[runLoadingJokeIdx].q}</p>
                        <p className="text-[11px] text-fg-subtle font-mono italic">{TESTING_JOKES[runLoadingJokeIdx].a}</p>
                      </div>
                    </div>
                  )}

                  {/* Test cards */}
                  <div className="space-y-2">
                    {filteredEntries.map(([key, state], cardIdx) => (
                      <div
                        key={key}
                        className="animate-slide-up motion-reduce:animate-none"
                        style={{ animationDelay: `${Math.min(cardIdx, 10) * 40}ms` }}
                      >
                      <TestCard
                        testKey={key}
                        testName={key.split('::')[0]}
                        device={state.device}
                        status={state.status}
                        durationMs={state.durationMs}
                        result={state.result}
                        healSuggestion={state.healSuggestion}
                        liveSteps={state.liveSteps}
                        isFlaky={flakyTests.has(key.split('::')[0])}
                        filePath={filePath}
                        onScreenshotClick={setModalUrl}
                        onHealApprove={(orig, healed) => handleHealApprove(key, orig, healed)}
                        onHealReject={() => handleHealReject(key)}
                        onRetry={() => handleRetry(filePath, lastOptions)}
                      />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Console — collapsible */}
        <div className="shrink-0 border-t border-border/60">
          <button
            onClick={() => setConsoleOpen(v => !v)}
            className="w-full flex items-center justify-between px-4 py-2 hover:bg-surface-2/40 transition-colors group"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-[10px] font-mono font-semibold text-fg-subtle uppercase tracking-widest">Console</span>
              {logLines.length > 0 && (
                <span className="text-[10px] text-fg-subtle bg-surface-2 px-1.5 py-0.5 rounded font-mono tabular-nums">{logLines.length}</span>
              )}
              {runStatus === 'running' && (
                <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
              )}
            </div>
            <span
              className={`text-fg-subtle text-[10px] transition-transform duration-200 ease-out ${
                consoleOpen ? '' : '-rotate-90'
              }`}
            >
              ▾
            </span>
          </button>
          <div
            className={`grid transition-[grid-template-rows] duration-200 ease-out ${
              consoleOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
            }`}
          >
            <div className="overflow-hidden min-h-0">
              <div className="h-44 md:h-56">
                <LiveLog lines={logLines} running={runStatus === 'running'} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      <ScreenshotModal url={modalUrl} onClose={() => setModalUrl(null)} />
      {showAIGen && (
        <AIGeneratorModal
          defaultUrl={recUrl}
          onClose={() => setShowAIGen(false)}
          onSaveAndRun={(fp) => void handleStartWithLog(fp, lastOptions ?? { engine: 'playwright', devices: 'desktop', headless: true, disableCors: true, visual: false, heal: true, watch: false, env: '.env' })}
        />
      )}
    </div>
  );
}
