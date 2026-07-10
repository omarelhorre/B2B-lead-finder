import type { Env } from "../config/schema.js";
import { createClaudeCodeProvider } from "./claude-code.js";
import { createOpenAIProvider } from "./openai.js";
import { AIError, type AIProvider } from "./types.js";

/**
 * Build the configured AI provider. Selection is driven by AI_PROVIDER; the
 * loader has already guaranteed that openai has a key when selected.
 */
export function createProvider(env: Env): AIProvider {
  switch (env.AI_PROVIDER) {
    case "openai":
      return createOpenAIProvider({ apiKey: env.OPENAI_API_KEY, model: env.AI_MODEL });
    case "claude-code":
      return createClaudeCodeProvider({ bin: env.CLAUDE_CODE_BIN });
    default: {
      // Exhaustiveness guard — unreachable given the zod-validated enum.
      const never: never = env.AI_PROVIDER;
      throw new AIError(`Unknown AI provider: ${String(never)}`);
    }
  }
}

export type { AIProvider } from "./types.js";
