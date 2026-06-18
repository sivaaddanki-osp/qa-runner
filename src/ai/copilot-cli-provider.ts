import { resolveBin, runCliPrompt } from './cli-base.js';
import type { AiProvider, AiRequest, AiResult, ModelTier } from './types.js';
import { zeroUsage } from './types.js';

// Copilot exposes its own model slugs (not the dated Anthropic ids). `copilot
// help` lists what a given account can use. Vision-capable defaults so the
// screenshot call sites work out of the box.
const DEFAULT_MODELS: Record<ModelTier, string> = {
  haiku: 'claude-haiku-4.5',
  sonnet: 'claude-sonnet-4.5',
};

/**
 * The no-key happy path: drive the user's already-authenticated GitHub Copilot
 * CLI in non-interactive mode. Uses the official, sanctioned product the same
 * way the Claude Code provider uses `claude` — no API key, no token reuse.
 *
 *   <prompt on stdin> | copilot -s --model <m> --no-ask-user
 *
 * The prompt is piped on STDIN — NOT passed via `-p`. `copilot -p` takes the
 * prompt inline, which tokenizes on whitespace (breaks multi-word prompts on
 * Windows) and hits ARG_MAX for large ARIA-tree snapshots; piped stdin avoids
 * both, and `-p` would make the CLI ignore stdin entirely. `-s` strips session
 * metadata for clean output; `--no-ask-user` stops it pausing for clarifying
 * questions. No tools are granted (no `--allow-tool`/`--allow-all-tools`), so it
 * can only answer, never run commands. A screenshot is attached via an `@path`
 * mention (PNG/JPEG, vision-capable models only).
 */
export class CopilotCliProvider implements AiProvider {
  private readonly models: Record<ModelTier, string>;

  constructor(models?: Partial<Record<ModelTier, string>>) {
    this.models = {
      haiku: models?.haiku ?? DEFAULT_MODELS.haiku,
      sonnet: models?.sonnet ?? DEFAULT_MODELS.sonnet,
    };
  }

  async complete(req: AiRequest): Promise<AiResult> {
    const combined = req.systemPrompt ? `${req.systemPrompt}\n\n${req.userPrompt}` : req.userPrompt;
    const cmd = resolveBin('copilot');
    const args = ['-s', '--model', this.models[req.tier], '--no-ask-user'];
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
