import { existsSync } from "node:fs";
import dotenv from "dotenv";
import { EnvSchema, type Env } from "./schema.js";
import { paths } from "./paths.js";

export interface AppConfig {
  env: Env;
  paths: typeof paths;
}

let cached: AppConfig | undefined;

/**
 * Load `.env`, validate/coerce with zod, and apply cross-field rules.
 * Throws a readable error (never a raw ZodError dump) on misconfiguration.
 */
export function loadConfig(options?: { reload?: boolean }): AppConfig {
  if (cached && !options?.reload) return cached;

  if (existsSync(paths.env)) {
    dotenv.config({ path: paths.env });
  }

  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new ConfigError(
      `Invalid configuration in .env:\n${lines.join("\n")}\n\nCopy .env.example to .env and fill in the required values.`,
    );
  }

  const env = parsed.data;

  // --- Cross-field validation ------------------------------------------------
  const problems: string[] = [];

  if (env.MIN_DELAY_MS > env.MAX_DELAY_MS) {
    problems.push("MIN_DELAY_MS must be <= MAX_DELAY_MS");
  }
  if (env.WARMUP_START > env.DAILY_CAP) {
    problems.push("WARMUP_START must be <= DAILY_CAP");
  }
  if (env.AI_PROVIDER === "openai" && !env.OPENAI_API_KEY) {
    problems.push("AI_PROVIDER=openai requires OPENAI_API_KEY");
  }

  if (problems.length > 0) {
    throw new ConfigError(`Invalid configuration in .env:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  }

  cached = { env, paths };
  return cached;
}

export class ConfigError extends Error {
  override name = "ConfigError";
}
