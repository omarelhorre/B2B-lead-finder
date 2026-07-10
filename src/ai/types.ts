import { z } from "zod";

// =============================================================================
// Domain data shared between the analysis layer (producer) and the AI layer.
// =============================================================================

export const BusinessSchema = z.object({
  name: z.string().min(1),
  website: z.string().min(1),
  country: z.string().min(2),
  city: z.string().optional(),
  niche: z.string().optional(),
});
export type Business = z.infer<typeof BusinessSchema>;

/** A single raw, verified observation produced by src/analysis/ (Phase 4). */
export const SiteFindingSchema = z.object({
  /** Stable machine id, e.g. "no-https", "missing-viewport", "old-copyright". */
  kind: z.string().min(1),
  /** Human-readable French specifics of what was observed. */
  detail: z.string().min(1),
  severity: z.enum(["low", "medium", "high"]),
  /** The concrete value seen (the actual proof), when applicable. */
  evidence: z.string().optional(),
});
export type SiteFinding = z.infer<typeof SiteFindingSchema>;

// =============================================================================
// analyzeSite: input + output
// =============================================================================

export interface SiteContext {
  business: Business;
  /** Verified findings. The AI MUST NOT invent anything outside this list. */
  findings: SiteFinding[];
  /** Optional homepage text excerpt for tone/context (never a source of facts). */
  pageExcerpt?: string;
}

/**
 * The AI's output: exactly ONE honest, specific observation, in French.
 * `basedOnFindingKinds` ties the observation back to real findings so we can
 * code-enforce that nothing was fabricated (see assertGrounded).
 */
export const SiteAnalysisSchema = z.object({
  observation: z.string().min(1),
  rationale: z.string().min(1),
  basedOnFindingKinds: z.array(z.string().min(1)).min(1),
  confidence: z.enum(["low", "medium", "high"]),
});
export type SiteAnalysis = z.infer<typeof SiteAnalysisSchema>;

// =============================================================================
// draftEmail: input + output
// =============================================================================

export interface Sender {
  name: string;
  company: string;
  email: string;
  phone?: string;
}

export interface EmailContext {
  business: Business;
  analysis: SiteAnalysis;
  sender: Sender;
  /** Real, citable prior work (e.g. AQLUMA + freelance web dev). Never invented. */
  socialProof: string;
  /** Call-window phrasing, e.g. "9h–midi". */
  callWindow: string;
  /** Hard cap on the body length. */
  maxWords: number;
}

/**
 * The AI-produced message. It deliberately does NOT contain the opt-out footer
 * or List-Unsubscribe wording — those are appended by the email layer so
 * compliance is guaranteed by code, not by the model.
 */
export const DraftedEmailSchema = z.object({
  subject: z.string().min(1),
  body: z.string().min(1),
});
export type DraftedEmailBase = z.infer<typeof DraftedEmailSchema>;

export interface DraftedEmail extends DraftedEmailBase {
  /** Computed by us from `body` — never trusted from the model. */
  wordCount: number;
}

// =============================================================================
// The provider contract
// =============================================================================

export interface AIProvider {
  readonly name: string;
  analyzeSite(input: SiteContext): Promise<SiteAnalysis>;
  draftEmail(input: EmailContext): Promise<DraftedEmail>;
}

export class AIError extends Error {
  override name = "AIError";
  constructor(message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
  }
}

// =============================================================================
// Shared parsing / validation helpers (used by both providers)
// =============================================================================

/**
 * Extract the first balanced top-level JSON object from arbitrary text.
 * Tolerates code fences and surrounding prose that models sometimes emit.
 * Brace-aware and string-aware so braces inside JSON strings don't fool it.
 */
export function extractJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/** Parse raw model text into a schema-validated object, or throw AIError. */
export function parseJsonResponse<T>(schema: z.ZodType<T>, raw: string, label: string): T {
  const json = extractJsonObject(raw);
  if (!json) {
    throw new AIError(`${label}: no JSON object found in model output`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new AIError(`${label}: model output was not valid JSON`, err);
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
    throw new AIError(`${label}: JSON did not match schema (${issues})`);
  }
  return result.data;
}

/**
 * Honesty guard: every finding kind the model claims to rely on must exist in
 * the verified findings we supplied. Fabricated references are rejected.
 */
export function assertGrounded(analysis: SiteAnalysis, findings: SiteFinding[]): void {
  const known = new Set(findings.map((f) => f.kind));
  const invented = analysis.basedOnFindingKinds.filter((k) => !known.has(k));
  if (invented.length > 0) {
    throw new AIError(
      `Analysis referenced finding kinds not present in verified data: ${invented.join(", ")}. ` +
        `Refusing to use a possibly fabricated observation.`,
    );
  }
}

/** Count words in the drafted body (whitespace-delimited, French-friendly). */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/u).length;
}
