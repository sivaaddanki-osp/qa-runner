// Backward-compatible surface. The implementation moved to src/ai/ when the AI
// layer became pluggable (Anthropic / OpenAI / Claude Code / Copilot). Existing
// imports of `callClaudeApi` and the usage/tier types keep working through here;
// new code can import from './ai/provider.js' and './ai/types.js' directly.
export type {
  ModelTier,
  ClaudeUsageSample,
  AiCallOptions as ClaudeCallOptions,
} from './ai/types.js';
export { callClaudeApi, callAi } from './ai/provider.js';
