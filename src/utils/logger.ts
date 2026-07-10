/* Minimal dependency-free structured logger with level filtering + colors. */

type Level = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const COLORS = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  gray: "\x1b[90m",
  blue: "\x1b[34m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  green: "\x1b[32m",
} as const;

const useColor = process.stdout.isTTY && process.env.NO_COLOR === undefined;
const color = (c: keyof typeof COLORS, s: string) => (useColor ? `${COLORS[c]}${s}${COLORS.reset}` : s);

function envLevel(): Level {
  const raw = (process.env.LOG_LEVEL ?? "info").toLowerCase();
  return (["debug", "info", "warn", "error"] as const).includes(raw as Level) ? (raw as Level) : "info";
}

let threshold = LEVEL_ORDER[envLevel()];

export function setLogLevel(level: Level): void {
  threshold = LEVEL_ORDER[level];
}

function emit(level: Level, msg: string, meta?: unknown): void {
  if (LEVEL_ORDER[level] < threshold) return;
  const ts = color("gray", new Date().toISOString());
  const tag = {
    debug: color("gray", "DEBUG"),
    info: color("blue", "INFO "),
    warn: color("yellow", "WARN "),
    error: color("red", "ERROR"),
  }[level];
  const stream = level === "error" || level === "warn" ? process.stderr : process.stdout;
  let line = `${ts} ${tag} ${msg}`;
  if (meta !== undefined) {
    line += " " + color("dim", typeof meta === "string" ? meta : safeJson(meta));
  }
  stream.write(line + "\n");
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export const logger = {
  debug: (msg: string, meta?: unknown) => emit("debug", msg, meta),
  info: (msg: string, meta?: unknown) => emit("info", msg, meta),
  warn: (msg: string, meta?: unknown) => emit("warn", msg, meta),
  error: (msg: string, meta?: unknown) => emit("error", msg, meta),
  success: (msg: string) => emit("info", color("green", "✓ ") + msg),
};
