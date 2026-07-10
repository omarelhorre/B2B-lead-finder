import { z } from "zod";

/**
 * Coercion helpers: everything arrives from process.env as a string.
 */
const boolFromEnv = z
  .string()
  .transform((v) => v.trim().toLowerCase())
  .pipe(z.enum(["true", "false"]))
  .transform((v) => v === "true");

const intFromEnv = (opts?: { min?: number; max?: number }) =>
  z
    .string()
    .transform((v) => v.trim())
    .pipe(z.coerce.number().int())
    .superRefine((n, ctx) => {
      if (opts?.min !== undefined && n < opts.min) {
        ctx.addIssue({ code: z.ZodIssueCode.too_small, minimum: opts.min, inclusive: true, type: "number", message: `must be >= ${opts.min}` });
      }
      if (opts?.max !== undefined && n > opts.max) {
        ctx.addIssue({ code: z.ZodIssueCode.too_big, maximum: opts.max, inclusive: true, type: "number", message: `must be <= ${opts.max}` });
      }
    });

const csvList = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean));

export const AiProviderEnum = z.enum(["claude-code", "openai"]);
export type AiProviderKind = z.infer<typeof AiProviderEnum>;

/**
 * Raw env schema — validates and coerces process.env.
 * Optional-but-required-conditionally fields are refined in loader.ts.
 */
export const EnvSchema = z.object({
  // Identity
  SENDER_NAME: z.string().min(1),
  SENDER_EMAIL: z.string().email(),
  SENDER_REPLY_TO: z.string().email().optional(),
  SENDER_COMPANY: z.string().min(1),
  SENDER_PHONE: z.string().default(""),

  // SMTP
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: intFromEnv({ min: 1, max: 65535 }),
  SMTP_SECURE: boolFromEnv,
  SMTP_USER: z.string().default(""),
  SMTP_PASS: z.string().default(""),

  // AI
  AI_PROVIDER: AiProviderEnum,
  AI_MODEL: z.string().default("gpt-4o-mini"),
  OPENAI_API_KEY: z.string().default(""),
  CLAUDE_CODE_BIN: z.string().default("claude"),

  // Analysis
  PAGESPEED_API_KEY: z.string().default(""),

  // Email content
  SENDER_SOCIAL_PROOF: z
    .string()
    .default("j'ai récemment développé la plateforme AQLUMA et plusieurs sites pour des indépendants"),
  CALL_WINDOW: z.string().default("9h–midi"),
  MAX_WORDS: intFromEnv({ min: 40 }).default("120"),
  DKIM_SELECTOR: z.string().default("default"),

  // Compliance
  ALLOWED_COUNTRIES: csvList.default("MA"),
  DAILY_CAP: intFromEnv({ min: 1 }).default("20"),
  WARMUP_START: intFromEnv({ min: 1 }).default("5"),
  WARMUP_INCREMENT: intFromEnv({ min: 0 }).default("3"),
  PER_DOMAIN_CAP: intFromEnv({ min: 1 }).default("2"),
  MIN_DELAY_MS: intFromEnv({ min: 0 }).default("45000"),
  MAX_DELAY_MS: intFromEnv({ min: 0 }).default("120000"),
  OPEN_TRACKING: boolFromEnv.default("false"),

  // Telegram
  TELEGRAM_BOT_TOKEN: z.string().default(""),
  TELEGRAM_CHAT_ID: z.string().default(""),

  // IMAP
  IMAP_HOST: z.string().default(""),
  IMAP_PORT: intFromEnv({ min: 1, max: 65535 }).default("993"),
  IMAP_SECURE: boolFromEnv.default("true"),
  IMAP_USER: z.string().default(""),
  IMAP_PASS: z.string().default(""),
});

export type Env = z.infer<typeof EnvSchema>;
