import { spawn } from "node:child_process";
import {
  AIError,
  assertGrounded,
  countWords,
  DraftedEmailSchema,
  parseJsonResponse,
  SiteAnalysisSchema,
  type AIProvider,
  type DraftedEmail,
  type EmailContext,
  type SiteAnalysis,
  type SiteContext,
} from "./types.js";
import { buildAnalysisPrompt, buildEmailPrompt, type Prompt } from "./prompts.js";

export interface ClaudeRunResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

/** Runs the Claude CLI with `args`, feeding `input` on stdin. Injectable for tests. */
export type ClaudeRunner = (args: string[], input: string) => Promise<ClaudeRunResult>;

export interface ClaudeCodeProviderOptions {
  bin?: string;
  timeoutMs?: number;
  /** Inject a runner for tests; defaults to spawning the real CLI. */
  run?: ClaudeRunner;
}

function defaultRunner(bin: string, timeoutMs: number): ClaudeRunner {
  return (args, input) =>
    new Promise<ClaudeRunResult>((resolve, reject) => {
      const child = spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";

      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new AIError(`Claude CLI timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
      child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
      child.on("error", (err) => {
        clearTimeout(timer);
        reject(new AIError(`Failed to spawn Claude CLI ("${bin}"). Is it installed and on PATH?`, err));
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ stdout, stderr, code });
      });

      child.stdin.write(input);
      child.stdin.end();
    });
}

/** Combine system + user into one headless prompt (claude -p takes a single prompt). */
function flatten(prompt: Prompt): string {
  return `${prompt.system}\n\n---\n\n${prompt.user}`;
}

export function createClaudeCodeProvider(options: ClaudeCodeProviderOptions = {}): AIProvider {
  const bin = options.bin ?? "claude";
  const timeoutMs = options.timeoutMs ?? 120_000;
  const run = options.run ?? defaultRunner(bin, timeoutMs);

  const complete = async (prompt: Prompt): Promise<string> => {
    const { stdout, stderr, code } = await run(["-p"], flatten(prompt));
    if (code !== 0) {
      throw new AIError(`Claude CLI exited with code ${code}${stderr ? `: ${stderr.trim()}` : ""}`);
    }
    if (!stdout.trim()) throw new AIError("Claude CLI returned an empty response");
    return stdout;
  };

  return {
    name: "claude-code",
    async analyzeSite(input: SiteContext): Promise<SiteAnalysis> {
      const raw = await complete(buildAnalysisPrompt(input));
      const analysis = parseJsonResponse(SiteAnalysisSchema, raw, "analyzeSite");
      assertGrounded(analysis, input.findings);
      return analysis;
    },
    async draftEmail(input: EmailContext): Promise<DraftedEmail> {
      const raw = await complete(buildEmailPrompt(input));
      const base = parseJsonResponse(DraftedEmailSchema, raw, "draftEmail");
      return { ...base, wordCount: countWords(base.body) };
    },
  };
}
