import { describe, it, expect } from "vitest";
import { ComplianceGate, type GateConfig } from "../../../src/compliance/gate.js";
import type { Lead } from "../../../src/leads/types.js";
import type { OutreachRecord } from "../../../src/tracking/types.js";

const NOW = new Date("2026-07-10T12:00:00Z");

/** Config with warm-up neutralized, so non-warmup tests isolate one rule. */
function cfg(over: Partial<GateConfig> = {}): GateConfig {
  return { allowedCountries: ["MA"], dailyCap: 1000, warmupStart: 1000, warmupIncrement: 0, perDomainCap: 2, ...over };
}

function lead(over: Partial<Lead> = {}): Lead {
  return { businessName: "Acme", website: "https://acme.ma", country: "MA", source: "csv", ...over };
}

function rec(over: Partial<OutreachRecord> = {}): OutreachRecord {
  return {
    id: "1",
    businessName: "Acme",
    website: "https://acme.ma",
    email: "old@acme.ma",
    domain: "acme.ma",
    country: "MA",
    status: "sent",
    observation: "",
    messageId: "",
    subject: "",
    sentAt: "2026-07-10T09:00:00Z",
    repliedAt: "",
    updatedAt: "",
    error: "",
    ...over,
  };
}

function gate(config: GateConfig, records: OutreachRecord[] = [], suppressed: string[] = []): ComplianceGate {
  return new ComplianceGate(config, { records, suppressed: new Set(suppressed), now: NOW });
}

describe("ComplianceGate.check", () => {
  it("allows a clean, in-country, never-contacted lead", () => {
    const g = gate(cfg());
    expect(g.check(lead(), "new@shop.ma")).toEqual({ allowed: true });
  });

  it("rejects an invalid email", () => {
    expect(gate(cfg()).check(lead(), "not-an-email").reason).toBe("invalid_email");
  });

  it("rejects a suppressed email (normalized match)", () => {
    const g = gate(cfg(), [], ["Stop@Shop.MA"]);
    expect(g.check(lead(), "stop@shop.ma").reason).toBe("suppressed");
  });

  it("rejects a lead outside the allowed countries", () => {
    expect(gate(cfg()).check(lead({ country: "FR" }), "new@shop.fr").reason).toBe("country_not_allowed");
    expect(gate(cfg()).check(lead({ country: undefined }), "new@shop.ma").reason).toBe("country_not_allowed");
  });

  it("rejects an already-contacted email", () => {
    const g = gate(cfg(), [rec({ email: "seen@shop.ma", domain: "shop.ma" })]);
    expect(g.check(lead(), "seen@shop.ma").reason).toBe("already_contacted");
  });

  it("rejects once today's warm-up cap is reached", () => {
    const records = [
      rec({ id: "1", email: "a@x.ma", domain: "x.ma" }),
      rec({ id: "2", email: "b@y.ma", domain: "y.ma" }),
    ];
    const g = gate(cfg({ dailyCap: 2, warmupStart: 2, warmupIncrement: 0 }), records);
    expect(g.check(lead(), "new@shop.ma").reason).toBe("daily_cap");
  });

  it("rejects once the per-domain cap is reached", () => {
    const records = [
      rec({ id: "1", email: "a@acme.ma", domain: "acme.ma" }),
      rec({ id: "2", email: "b@acme.ma", domain: "acme.ma" }),
    ];
    const g = gate(cfg({ perDomainCap: 2 }), records);
    expect(g.check(lead(), "c@acme.ma").reason).toBe("domain_cap");
  });
});

describe("ComplianceGate warm-up", () => {
  it("grows the daily cap with account age (days since first send)", () => {
    // First send 2 days before NOW -> ageDays=2 -> 5 + 3*2 = 11 (< dailyCap 20).
    const records = [rec({ sentAt: "2026-07-08T09:00:00Z", email: "a@x.ma", domain: "x.ma" })];
    const g = gate(cfg({ dailyCap: 20, warmupStart: 5, warmupIncrement: 3 }), records);
    expect(g.dailyCap).toBe(11);
  });

  it("uses warmupStart on the very first day (no prior sends)", () => {
    const g = gate(cfg({ dailyCap: 20, warmupStart: 5, warmupIncrement: 3 }), []);
    expect(g.dailyCap).toBe(5);
    expect(g.remainingToday).toBe(5);
  });
});

describe("ComplianceGate.commit", () => {
  it("counts committed sends against dedup and the daily cap within a run", () => {
    const g = gate(cfg({ dailyCap: 2, warmupStart: 2, warmupIncrement: 0 }));
    expect(g.check(lead(), "one@shop.ma").allowed).toBe(true);
    g.commit("one@shop.ma");
    // same email now deduped
    expect(g.check(lead(), "one@shop.ma").reason).toBe("already_contacted");
    // second distinct send fills the cap
    g.commit("two@shop.ma");
    expect(g.check(lead(), "three@shop.ma").reason).toBe("daily_cap");
  });
});
