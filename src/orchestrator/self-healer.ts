import { readFileSync, writeFileSync } from 'fs';
import { callClaudeApi } from '../anthropic-client.js';
import type { ClaudeUsageSample } from '../anthropic-client.js';
import { parseStep } from '../parser/md-parser.js';
import type { TestStep } from '../types.js';

interface HealSuggestion {
  healed: boolean;
  newStep?: string;
  explanation?: string;
}

function parseHealResponse(raw: string): HealSuggestion {
  const jsonMatch = raw.match(/```json\s*([\s\S]+?)\s*```/) ?? raw.match(/(\{[\s\S]+\})/);
  if (!jsonMatch) return { healed: false };

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonMatch[1]);
  } catch {
    return { healed: false };
  }

  if (typeof parsed !== 'object' || parsed === null) return { healed: false };

  const obj = parsed as Record<string, unknown>;
  const healed = obj.healed === true;
  const newStep = typeof obj.newStep === 'string' ? obj.newStep : undefined;
  const explanation = typeof obj.explanation === 'string' ? obj.explanation : undefined;
  return { healed, newStep, explanation };
}

export class SelfHealer {
  private usageSink?: (sample: ClaudeUsageSample) => void;

  constructor(usageSink?: (sample: ClaudeUsageSample) => void) {
    this.usageSink = usageSink;
  }

  async healStep(
    step: TestStep,
    error: string,
    screenshotBase64: string,
  ): Promise<{ healed: boolean; newStep?: TestStep; explanation?: string }> {
    const systemPrompt = `You repair failed QA test steps by inspecting a screenshot of the page at the moment of failure.

If the screenshot reveals the correct element or updated wording, propose a healed step in the same syntax as the original (e.g. "- Click: updated button text"). If you cannot confidently identify a fix, set healed=false.

Respond with ONLY a fenced JSON block in this exact shape — no prose, no preamble:

\`\`\`json
{
  "healed": true | false,
  "newStep": "- Click: updated button text",
  "explanation": "why the original failed and what changed"
}
\`\`\``;

    const userPrompt = `Original step: "${step.raw}"\nError: "${error}"`;

    const text = await callClaudeApi({
      tier: 'sonnet',
      systemPrompt,
      userPrompt,
      imageBase64: screenshotBase64,
      usageSink: this.usageSink,
    });
    const suggestion = parseHealResponse(text);

    if (!suggestion.healed || !suggestion.newStep) return { healed: false };

    const healed = parseStep(suggestion.newStep);
    return { healed: true, newStep: healed, explanation: suggestion.explanation };
  }

  rewriteStepInFile(filePath: string, original: string, healed: string): void {
    const content = readFileSync(filePath, 'utf-8');
    const updated = content.replace(original, healed);
    writeFileSync(filePath, updated, 'utf-8');
  }
}
