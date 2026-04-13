import Anthropic from '@anthropic-ai/sdk';
import { callClaude as callClaudeSubprocess } from './claude-code-client.js';

let anthropicClient: Anthropic | null = null;

function getClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (!anthropicClient) anthropicClient = new Anthropic();
  return anthropicClient;
}

/**
 * Calls Claude via the Anthropic SDK when ANTHROPIC_API_KEY is set (fast async HTTP),
 * or falls back to the `claude` CLI subprocess if no API key is available.
 */
export async function callClaudeApi(prompt: string, imageBase64?: string): Promise<string> {
  const client = getClient();

  // Fallback: no API key — use the CLI subprocess (existing behaviour)
  if (!client) {
    return callClaudeSubprocess(prompt, imageBase64);
  }

  const content: Anthropic.MessageParam['content'] = [];

  if (imageBase64) {
    content.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: 'image/png',
        data: imageBase64,
      },
    });
  }

  content.push({ type: 'text', text: prompt });

  const msg = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    messages: [{ role: 'user', content }],
  });

  const block = msg.content.find((b) => b.type === 'text');
  return block && block.type === 'text' ? block.text.trim() : '';
}
