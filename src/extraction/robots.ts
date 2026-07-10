import { toUrl } from "../utils/validation.js";
import { logger } from "../utils/logger.js";

export interface RobotsPolicy {
  /** True if `pathname` (path + optional query) may be fetched. */
  isAllowed(pathname: string): boolean;
}

/** A policy that permits everything — used when robots.txt is missing/unreachable. */
export const ALLOW_ALL: RobotsPolicy = { isAllowed: () => true };

interface Rule {
  allow: boolean;
  /** Compiled matcher for the (possibly wildcarded) path pattern. */
  test: (path: string) => boolean;
  /** Specificity for longest-match wins (pattern length sans wildcards). */
  length: number;
}

/** Convert a robots path pattern (supports `*` and end-anchor `$`) to a matcher. */
function compilePattern(pattern: string): (path: string) => boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const escaped = body.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  const re = new RegExp("^" + escaped + (anchored ? "$" : ""));
  return (path: string) => re.test(path);
}

/**
 * Parse robots.txt content and return a policy for `userAgent`.
 * Implements the common subset: user-agent grouping, Allow/Disallow,
 * `*`/`$` wildcards, longest-match-wins with Allow winning ties (Google's rule).
 */
export function parseRobots(content: string, userAgent: string): RobotsPolicy {
  const ua = userAgent.toLowerCase();

  // Group rules by the user-agent tokens that introduce them.
  interface Group {
    agents: string[];
    rules: Rule[];
  }
  const groups: Group[] = [];
  let current: Group | undefined;
  let expectingAgent = false; // consecutive user-agent lines share the next ruleset

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (field === "user-agent") {
      if (!current || !expectingAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      expectingAgent = true;
    } else if (field === "allow" || field === "disallow") {
      if (!current) continue; // rule before any user-agent — ignore
      expectingAgent = false;
      // "Disallow:" with empty value imposes no restriction; skip it.
      if (field === "disallow" && value === "") continue;
      if (value === "") continue;
      current.rules.push({ allow: field === "allow", test: compilePattern(value), length: value.replace(/[*$]/g, "").length });
    }
  }

  // Pick the most specific matching group; fall back to the "*" group.
  let chosen: Rule[] = [];
  let bestSpecificity = -1;
  let wildcard: Rule[] | undefined;
  for (const g of groups) {
    for (const agent of g.agents) {
      if (agent === "*") {
        wildcard = g.rules;
      } else if (ua.includes(agent) && agent.length > bestSpecificity) {
        bestSpecificity = agent.length;
        chosen = g.rules;
      }
    }
  }
  const rules = bestSpecificity >= 0 ? chosen : (wildcard ?? []);

  return {
    isAllowed(pathname: string): boolean {
      let decision = true;
      let bestLen = -1;
      for (const rule of rules) {
        if (rule.test(pathname) && rule.length >= bestLen) {
          // On equal length, Allow wins: process so allow overrides disallow.
          if (rule.length > bestLen || rule.allow) {
            decision = rule.allow;
            bestLen = rule.length;
          }
        }
      }
      return decision;
    },
  };
}

export interface RobotsCheckerOptions {
  userAgent: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Fetches and caches robots.txt per origin, then answers isAllowed(url).
 * A missing/erroring robots.txt is treated as allow-all (standard behavior).
 */
export class RobotsChecker {
  private readonly cache = new Map<string, RobotsPolicy>();
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: RobotsCheckerOptions) {
    this.userAgent = options.userAgent;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async isAllowed(rawUrl: string): Promise<boolean> {
    const url = toUrl(rawUrl);
    if (!url) return false;
    const policy = await this.policyFor(url.origin);
    return policy.isAllowed(url.pathname + url.search);
  }

  private async policyFor(origin: string): Promise<RobotsPolicy> {
    const cached = this.cache.get(origin);
    if (cached) return cached;

    let policy = ALLOW_ALL;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(`${origin}/robots.txt`, {
        signal: controller.signal,
        headers: { "user-agent": this.userAgent },
        redirect: "follow",
      });
      if (res.ok) {
        policy = parseRobots(await res.text(), this.userAgent);
      }
    } catch (err) {
      logger.debug(`robots.txt fetch failed for ${origin}; assuming allow-all`, err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(timer);
    }

    this.cache.set(origin, policy);
    return policy;
  }
}
