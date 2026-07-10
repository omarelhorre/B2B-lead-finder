import { emailDomain, normalizeEmail } from "../utils/validation.js";
import type { Lead } from "../leads/types.js";
import type { OutreachRecord } from "../tracking/types.js";
import { isCountryAllowed } from "./country.js";

export type GateReason =
  | "invalid_email"
  | "suppressed"
  | "country_not_allowed"
  | "already_contacted"
  | "daily_cap"
  | "domain_cap";

export interface GateDecision {
  allowed: boolean;
  reason?: GateReason;
  detail?: string;
}

export interface GateConfig {
  allowedCountries: readonly string[];
  dailyCap: number;
  warmupStart: number;
  warmupIncrement: number;
  perDomainCap: number;
}

export interface GateState {
  records: OutreachRecord[];
  suppressed: Set<string>;
  /** Injectable clock for deterministic tests. */
  now?: Date;
}

const DAY_MS = 86_400_000;

/** UTC calendar-day index (days since epoch) for an ISO timestamp. */
function utcDay(iso: string): number | null {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.floor(t / DAY_MS);
}

/**
 * Enforces the outreach rules before any send, in this order:
 *   invalid email -> suppression -> country -> dedup -> daily cap -> domain cap
 *
 * The daily cap is the warm-up-adjusted effective cap. The gate keeps in-memory
 * counters and must be told about each successful send via commit(), so caps and
 * dedup hold across a single run without re-reading the store each time.
 */
export class ComplianceGate {
  private readonly cfg: GateConfig;
  private readonly suppressed: Set<string>;
  private readonly contacted: Set<string>;
  private readonly domainCounts: Map<string, number>;
  private sentToday: number;
  private readonly effectiveDailyCap: number;

  constructor(cfg: GateConfig, state: GateState) {
    this.cfg = cfg;
    // Normalize defensively so callers can't slip in mixed-case entries.
    this.suppressed = new Set();
    for (const e of state.suppressed) {
      const n = normalizeEmail(e);
      if (n) this.suppressed.add(n);
    }
    this.contacted = new Set();
    this.domainCounts = new Map();

    const now = state.now ?? new Date();
    const today = Math.floor(now.getTime() / DAY_MS);
    let sentToday = 0;
    let firstSendDay: number | null = null;

    for (const r of state.records) {
      const email = normalizeEmail(r.email);
      if (email) this.contacted.add(email);
      if (r.domain) this.domainCounts.set(r.domain, (this.domainCounts.get(r.domain) ?? 0) + 1);

      const day = utcDay(r.sentAt);
      if (day !== null) {
        if (day === today) sentToday++;
        if (firstSendDay === null || day < firstSendDay) firstSendDay = day;
      }
    }

    this.sentToday = sentToday;

    // Warm-up: cap grows with account age (days since first-ever send).
    const ageDays = firstSendDay === null ? 0 : Math.max(0, today - firstSendDay);
    this.effectiveDailyCap = Math.min(cfg.dailyCap, cfg.warmupStart + cfg.warmupIncrement * ageDays);
  }

  /** Today's effective cap after warm-up (useful for logging/status). */
  get dailyCap(): number {
    return this.effectiveDailyCap;
  }

  get remainingToday(): number {
    return Math.max(0, this.effectiveDailyCap - this.sentToday);
  }

  check(lead: Lead, rawEmail: string): GateDecision {
    const email = normalizeEmail(rawEmail);
    if (!email) return { allowed: false, reason: "invalid_email", detail: rawEmail };

    if (this.suppressed.has(email)) return { allowed: false, reason: "suppressed", detail: email };

    if (!isCountryAllowed(lead.country, this.cfg.allowedCountries)) {
      return { allowed: false, reason: "country_not_allowed", detail: lead.country ?? "(unknown)" };
    }

    if (this.contacted.has(email)) return { allowed: false, reason: "already_contacted", detail: email };

    if (this.sentToday >= this.effectiveDailyCap) {
      return { allowed: false, reason: "daily_cap", detail: `${this.sentToday}/${this.effectiveDailyCap} today` };
    }

    const domain = emailDomain(email);
    if (domain && (this.domainCounts.get(domain) ?? 0) >= this.cfg.perDomainCap) {
      return { allowed: false, reason: "domain_cap", detail: `${domain}: ${this.domainCounts.get(domain)}/${this.cfg.perDomainCap}` };
    }

    return { allowed: true };
  }

  /** Record a successful send so subsequent checks in this run respect it. */
  commit(rawEmail: string): void {
    const email = normalizeEmail(rawEmail);
    if (!email) return;
    this.contacted.add(email);
    this.sentToday++;
    const domain = emailDomain(email);
    if (domain) this.domainCounts.set(domain, (this.domainCounts.get(domain) ?? 0) + 1);
  }
}
