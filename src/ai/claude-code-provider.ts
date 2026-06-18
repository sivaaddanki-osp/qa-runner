import { resolveBin, runCliPrompt } from './cli-base.js';
import type { AiProvider, AiRequest, AiResult } from './types.js';
import { zeroUsage } from './types.js';

/**
 * Explicit "use my local Claude Code CLI" provider. Drives `claude` via the
 * shared async, concurrency-capped runner (so calls pipeline rather than block).
 *
 * `--tools ""` = no tools available: the agent cannot run commands or touch files
 * even when fed untrusted page content — it can only return a text/vision answer.
 * `-p` reads the prompt from stdin.
 */
export class ClaudeCodeProvider implements AiProvider {
  async complete(req: AiRequest): Promise<AiResult> {
    const combined = req.systemPrompt ? `${req.systemPrompt}\n\n${req.userPrompt}` : req.userPrompt;
    const cmd = resolveBin('claude');
    const args = ['--tools', '', '-p'];
    const text = await runCliPrompt({
      cmd,
      args,
      prompt: combined,
      imageBase64: req.imageBase64,
      imageMediaType: req.imageMediaType,
    });
    return { text, usage: zeroUsage(req.tier) };
  }
}
