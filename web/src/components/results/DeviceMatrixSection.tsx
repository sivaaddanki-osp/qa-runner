'use client';

import type { RunReport, TestStatus } from '@/types/qa-runner';

interface MatrixRow {
  testName: string;
  cells: { device: string; status: TestStatus | undefined }[];
}

const CELL_LABEL: Record<TestStatus, { glyph: string; cls: string }> = {
  pass: { glyph: '✓', cls: 'text-success font-semibold' },
  fail: { glyph: '✗', cls: 'text-danger font-semibold' },
  skip: { glyph: '—', cls: 'text-fg-subtle' },
};

export default function DeviceMatrixSection({ report }: { report: RunReport }) {
  const deviceNames = report.devices.map((d) => d.name);
  if (deviceNames.length === 0) return null;

  const rowMap = new Map<string, Map<string, TestStatus>>();
  for (const suite of report.suites) {
    for (const result of suite.results) {
      if (!rowMap.has(result.test.name)) rowMap.set(result.test.name, new Map());
      rowMap.get(result.test.name)?.set(result.device.name, result.status);
    }
  }
  const rows: MatrixRow[] = [...rowMap.entries()].map(([testName, deviceMap]) => ({
    testName,
    cells: deviceNames.map((device) => ({ device, status: deviceMap.get(device) })),
  }));
  if (rows.length === 0) return null;

  return (
    <section className="space-y-3">
      <h2 className="section-header">Device Matrix</h2>
      <div className="card overflow-x-auto">
        <table className="w-full text-xs min-w-[420px]">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left px-3.5 py-2.5 text-fg-subtle font-medium">Test</th>
              {deviceNames.map((name) => (
                <th key={name} className="px-3.5 py-2.5 text-fg-subtle font-medium text-center">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.testName} className="border-b border-border/50 last:border-0">
                <td className="px-3.5 py-2 text-fg-muted">{row.testName}</td>
                {row.cells.map((cell) => {
                  const meta = cell.status ? CELL_LABEL[cell.status] : CELL_LABEL.skip;
                  return (
                    <td key={cell.device} className={`px-3.5 py-2 text-center ${meta.cls}`}>
                      {meta.glyph}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
