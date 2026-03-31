import axios from 'axios';
import type { RunReport } from '../types.js';

interface SlackBlock {
  type: string;
  text?: { type: string; text: string };
  fields?: Array<{ type: string; text: string }>;
}

function buildSlackPayload(report: RunReport, reportUrl?: string): Record<string, unknown> {
  const status = report.totalFailed === 0 ? '✅ Passed' : '❌ Failed';
  const color = report.totalFailed === 0 ? '#68d391' : '#fc8181';

  const fields: SlackBlock[] = [
    {
      type: 'section',
      fields: [
        { type: 'mrkdwn', text: `*Passed*\n${report.totalPassed}` },
        { type: 'mrkdwn', text: `*Failed*\n${report.totalFailed}` },
        { type: 'mrkdwn', text: `*Engine*\n${report.engine}` },
        { type: 'mrkdwn', text: `*Duration*\n${(report.duration / 1000).toFixed(1)}s` },
      ],
    },
  ];

  if (reportUrl) {
    fields.push({
      type: 'section',
      text: { type: 'mrkdwn', text: `<${reportUrl}|View Full Report>` },
    });
  }

  return {
    attachments: [
      {
        color,
        blocks: [
          {
            type: 'header',
            text: { type: 'plain_text', text: `QA Run ${status} — ${report.runId}` },
          },
          ...fields,
        ],
      },
    ],
  };
}

function buildTeamsPayload(report: RunReport): Record<string, unknown> {
  const status = report.totalFailed === 0 ? 'Passed ✅' : 'Failed ❌';
  return {
    '@type': 'MessageCard',
    '@context': 'http://schema.org/extensions',
    summary: `QA Run ${status}`,
    themeColor: report.totalFailed === 0 ? '00b94f' : 'e53e3e',
    title: `QA Run ${status} — ${report.runId}`,
    sections: [
      {
        facts: [
          { name: 'Passed', value: String(report.totalPassed) },
          { name: 'Failed', value: String(report.totalFailed) },
          { name: 'Engine', value: report.engine },
          { name: 'Duration', value: `${(report.duration / 1000).toFixed(1)}s` },
        ],
      },
    ],
  };
}

export async function sendNotification(
  target: string,
  report: RunReport,
  webhookUrl: string,
  reportUrl?: string,
): Promise<void> {
  const payload =
    target === 'teams' ? buildTeamsPayload(report) : buildSlackPayload(report, reportUrl);

  await axios.post(webhookUrl, payload, {
    headers: { 'Content-Type': 'application/json' },
    timeout: 10000,
  });
}
