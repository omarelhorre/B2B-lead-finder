#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { logger, setLogLevel } from "./utils/logger.js";
import { ConfigError } from "./config/loader.js";

interface Command {
  readonly summary: string;
  run(ctx: CommandContext): Promise<void>;
}

export interface CommandContext {
  args: string[];
  flags: Flags;
}

export type Flags = Record<string, string | boolean>;

const USAGE = `
b2b — B2B Lead Finder & compliant French cold outreach

Usage:
  b2b <command> [options]

Commands:
  init                Interactive setup wizard (.env + data files)
  run                 Run the outreach pipeline
    --dry-run           Analyze & draft, but do not send or write history
    --limit <n>         Process at most n leads this run
  status              Show outreach stats from data/outreach.csv
  export              Export filtered outreach data
    --status <s>        Filter by status (sent, replied, bounced, ...)
    --out <file>        Output file (default: stdout)
  unsubscribe <email> Add an address to the suppression list

Global options:
  -h, --help          Show this help
  -v, --version       Show version
  --log-level <lvl>   debug | info | warn | error (default: info)

Compliance is enforced on every run: suppression list, allowed-countries,
daily/per-domain caps, warm-up, dedup, and a working opt-out on every email.
`.trim();

/** Tiny argv parser: splits leading positionals from --flags (bool or =value). */
export function parseArgv(argv: string[]): { command?: string; ctx: CommandContext } {
  const flags: Flags = {};
  const positionals: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i]!;
    if (tok.startsWith("--")) {
      const eq = tok.indexOf("=");
      if (eq !== -1) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else {
        const key = tok.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("-")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (tok.startsWith("-") && tok.length > 1) {
      // short flags: -h -v (each char is a boolean flag)
      for (const ch of tok.slice(1)) flags[ch] = true;
    } else {
      positionals.push(tok);
    }
  }

  const command = positionals.shift();
  return { command, ctx: { args: positionals, flags } };
}

async function loadCommand(name: string): Promise<Command | undefined> {
  switch (name) {
    case "init":
      return (await import("./commands/init.js")).default;
    case "run":
      return (await import("./commands/run.js")).default;
    case "status":
      return (await import("./commands/status.js")).default;
    case "export":
      return (await import("./commands/export.js")).default;
    case "unsubscribe":
      return (await import("./commands/unsubscribe.js")).default;
    default:
      return undefined;
  }
}

async function main(): Promise<number> {
  const { command, ctx } = parseArgv(process.argv.slice(2));

  if (typeof ctx.flags["log-level"] === "string") {
    const lvl = ctx.flags["log-level"];
    if (lvl === "debug" || lvl === "info" || lvl === "warn" || lvl === "error") setLogLevel(lvl);
  }

  if (ctx.flags.v || ctx.flags.version) {
    process.stdout.write(`${await version()}\n`);
    return 0;
  }

  if (!command) {
    // No command: usage on stdout, non-zero exit so scripts notice.
    process.stdout.write(USAGE + "\n");
    return 1;
  }

  if (ctx.flags.h || ctx.flags.help) {
    process.stdout.write(USAGE + "\n");
    return 0;
  }

  const cmd = await loadCommand(command);
  if (!cmd) {
    logger.error(`Unknown command: ${command}`);
    process.stdout.write("\n" + USAGE + "\n");
    return 1;
  }

  await cmd.run(ctx);
  return 0;
}

async function version(): Promise<string> {
  try {
    const { readFileSync } = await import("node:fs");
    const { paths } = await import("./config/paths.js");
    const pkg = JSON.parse(readFileSync(`${paths.root}/package.json`, "utf8")) as { version?: string };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

/** True when this module is the process entrypoint (not imported by a test). */
function isEntrypoint(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isEntrypoint()) {
  main()
    .then((code) => process.exit(code))
    .catch((err: unknown) => {
      if (err instanceof ConfigError) {
        logger.error(err.message);
      } else {
        logger.error("Fatal error", err instanceof Error ? err.stack ?? err.message : String(err));
      }
      process.exit(1);
    });
}
