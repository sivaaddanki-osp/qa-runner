export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { getRunEntry, addLineListener } from '@/lib/process-registry';
import { parseStdoutLine, type ParserContext } from '@/lib/stdout-parser';
import type { SSEEvent } from '@/types/qa-runner';

function sseData(event: SSEEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export async function GET(req: NextRequest) {
  const runId = req.nextUrl.searchParams.get('runId') ?? '';
  const entry = getRunEntry(runId);

  if (!entry) {
    return new Response('Run not found', { status: 404 });
  }

  const ctx: ParserContext = { runId, currentTest: '', currentDevice: '' };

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

      // The exit marker carries the process exit code; forward it as a typed event so
      // the client can distinguish a clean finish (0) from a crash/failure (non-zero)
      // before the stream closes.
      function sendExit(line: string) {
        const code = Number(line.slice('__PROCESS_EXIT__:'.length).trim());
        send({ type: 'run_exit', runId, code: Number.isNaN(code) ? 1 : code });
      }

      // Drain buffered lines first
      for (const line of entry.lines) {
        const event = parseStdoutLine(line, ctx);
        if (event) send(event);
        if (line.startsWith('__PROCESS_EXIT__')) {
          sendExit(line);
          controller.close();
          return;
        }
      }

      // If already done, close immediately
      if (entry.status === 'done' || entry.status === 'error' || entry.status === 'stopped') {
        controller.close();
        return;
      }

      // Listen for new lines
      const removeListener = addLineListener(runId, (line) => {
        const event = parseStdoutLine(line, ctx);
        if (event) send(event);
        if (line.startsWith('__PROCESS_EXIT__')) {
          sendExit(line);
          try { controller.close(); } catch { /* already closed */ }
          removeListener();
        }
      });

      // Keepalive every 25s
      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(sseData({ type: 'keepalive' })));
        } catch {
          clearInterval(keepalive);
          removeListener();
        }
      }, 25000);

      // Clean up on client disconnect
      req.signal.addEventListener('abort', () => {
        clearInterval(keepalive);
        removeListener();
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
