'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import ScreenshotModal from '../ScreenshotModal';
import RunSwitcher from './RunSwitcher';
import StatsSection, { sumPhases } from './StatsSection';
import NeedsReviewSection, { type FlatStep } from './NeedsReviewSection';
import AnomaliesSection from './AnomaliesSection';
import A11ySection from './A11ySection';
import RegressionSection from './RegressionSection';
import DeviceMatrixSection from './DeviceMatrixSection';
import TrendsSection from './TrendsSection';
import { useToast } from '../ToastProvider';
import type { RunReport, AnomalyReport, A11yIssue, RegressionDiff } from '@/types/qa-runner';
import type { HistoryEntry } from '@/app/api/run/history/route';

function SkeletonCards() {
  return (
    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="skeleton h-24" />
      ))}
    </div>
  );
}

export default function ResultsPage() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [report, setReport] = useState<RunReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalUrl, setModalUrl] = useState<string | null>(null);

  // Load run history once; honor ?runId= deep links, else default to latest
  useEffect(() => {
    fetch('/api/run/history')
      .then((r) => r.json())
      .then((d: { history: HistoryEntry[] }) => {
        const entries = d.history ?? [];
        setHistory(entries);
        const fromUrl = searchParams.get('runId');
        if (fromUrl && entries.some((e) => e.runId === fromUrl)) setSelected(fromUrl);
        else if (entries.length > 0) setSelected(entries[0].runId);
      })
      .catch(() => {
        toast.error('Could not load run history', 'The local server could not return past runs.');
      })
      .finally(() => setHistoryLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch the full report whenever the selection changes
  useEffect(() => {
    if (!selected) return;
    setLoading(true);
    setError(null);
    fetch(`/api/run/report?runId=${encodeURIComponent(selected)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? 'Report not found for this run' : 'Failed to load report');
        return (await r.json()) as RunReport;
      })
      .then(setReport)
      .catch((err: unknown) => {
        setReport(null);
        setError(err instanceof Error ? err.message : 'Failed to load report');
      })
      .finally(() => setLoading(false));
  }, [selected]);

  const derived = useMemo(() => {
    if (!report) return null;
    const needsReview: FlatStep[] = [];
    const anomalies: AnomalyReport[] = [];
    const a11yIssues: A11yIssue[] = [];
    const diffs: RegressionDiff[] = [];
    const allPhases = [];
    for (const suite of report.suites) {
      diffs.push(...suite.regressionDiffs);
      for (const result of suite.results) {
        anomalies.push(...result.anomalies);
        if (result.a11yIssues) a11yIssues.push(...result.a11yIssues);
        for (const step of result.steps) {
          allPhases.push(step.phases);
          if (step.needsReview) {
            needsReview.push({ step, testName: result.test.name, deviceName: result.device.name });
          }
        }
      }
    }
    return { needsReview, anomalies, a11yIssues, diffs, phaseTotals: sumPhases(allPhases) };
  }, [report]);

  return (
    <div className="flex-1 overflow-y-auto premium-scroll">
      <div className="px-4 sm:px-6 py-6 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
          <h1 className="font-serif text-display font-semibold text-fg tracking-tight">Results</h1>
          {history.length > 0 && (
            <RunSwitcher history={history} selected={selected} onSelect={setSelected} />
          )}
        </div>

        {historyLoaded && history.length === 0 && (
          <div className="flex flex-col items-center justify-center py-24 text-fg-subtle gap-4 animate-fade-in">
            <div className="text-6xl opacity-20">▤</div>
            <p className="text-sm font-serif tracking-tight">
              No runs yet — start one from the Run page or the CLI
            </p>
          </div>
        )}

        {error && (
          <div className="card border-danger/40 bg-danger-soft p-4 text-sm text-danger">
            {error}
          </div>
        )}

        {loading && <SkeletonCards />}

        {!loading && report && derived && (
          <>
            <StatsSection stats={report.stats} phaseTotals={derived.phaseTotals} />
            <NeedsReviewSection items={derived.needsReview} onScreenshotClick={setModalUrl} />
            <AnomaliesSection anomalies={derived.anomalies} onScreenshotClick={setModalUrl} />
            <A11ySection issues={derived.a11yIssues} />
            <RegressionSection diffs={derived.diffs} onScreenshotClick={setModalUrl} />
            <DeviceMatrixSection report={report} />
            <TrendsSection history={history} selected={selected} onSelect={setSelected} />
          </>
        )}
      </div>
      <ScreenshotModal url={modalUrl} onClose={() => setModalUrl(null)} />
    </div>
  );
}
