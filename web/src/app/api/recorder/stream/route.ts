export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { getRecorderEntry, addRecorderListener } from '@/lib/recorder-registry';
import type { SSEEvent } from '@/types/qa-runner';

function sseData(event: SSEEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

interface RecorderLine {
  type: 'step' | 'done';
  stepMarkdown?: string;
  content?: string;
}

export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get('sessionId') ?? '';
  const entry = getRecorderEntry(sessionId);
  if (!entry) return new Response('Session not found', { status: 404 });

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      function send(event: SSEEvent) {
        try {
          controller.enqueue(encoder.encode(sseData(event)));
        } catch {
          // client disconnected
        }
      }

      function parseLine(line: string) {
        if (!line.trim() || line === '__RECORDER_EXIT__') {
          if (line === '__RECORDER_EXIT__') {
            try { controller.close(); } catch { /* ignore */ }
          }
          return;
        }
        try {
          const parsed = JSON.parse(line) as RecorderLine;
          if (parsed.type === 'step' && parsed.stepMarkdown) {
            send({ type: 'recorder_step', sessionId, stepMarkdown: parsed.stepMarkdown });
          } else if (parsed.type === 'done' && parsed.content) {
            send({ type: 'recorder_done', sessionId, content: parsed.content });
            try { controller.close(); } catch { /* ignore */ }
          }
        } catch {
          // skip non-JSON lines
        }
      }

      for (const line of entry.lines) parseLine(line);

      if (entry.status === 'done' || entry.status === 'stopped') {
        try { controller.close(); } catch { /* ignore */ }
        return;
      }

      const remove = addRecorderListener(sessionId, (line) => {
        parseLine(line);
        if (line === '__RECORDER_EXIT__') remove();
      });

      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(sseData({ type: 'keepalive' })));
        } catch {
          clearInterval(keepalive);
          remove();
        }
      }, 25000);

      req.signal.addEventListener('abort', () => {
        clearInterval(keepalive);
        remove();
        try { controller.close(); } catch { /* ignore */ }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
