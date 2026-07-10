import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pipeline, type PipelineDeps } from "../../../src/pipeline/pipeline.js";
import { OutreachStore } from "../../../src/tracking/outreach-store.js";
import { ComplianceGate, type GateConfig } from "../../../src/compliance/gate.js";
import type { Lead, LeadSource } from "../../../src/leads/types.js";
import type { AnalysisOutcome } from "../../../src/analysis/analyzer.js";
import type { OutgoingEmail, SendResult } from "../../../src/email/sender.js";
import { sampleAnalysis } from "../../fixtures/ai.js";

const GATE_CFG: GateConfig = { allowedCountries: ["MA"], dailyCap: 1000, warmupStart: 1000, warmupIncrement: 0, perDomainCap: 100 };

function lead(name: string, website: string, country = "MA"): Lead {
  return { businessName: name, website, country, source: "csv" };
}

function fakeLeadSource(leads: Lead[]): LeadSource {
  return {
    name: "fake",
    async *discover() {
      yield* leads;
    },
  };
}

function fakeExtractor(map: Record<string, string | undefined>) {
  return { extract: async (website: string) => ({ primary: map[website] }) };
}

function fakeAnalyzer(outcome: (lead: Lead) => AnalysisOutcome) {
  return { analyze: async (l: Lead) => outcome(l) };
}

const okOutcome: AnalysisOutcome = { reachable: true, findings: [{ kind: "no-https", detail: "d", severity: "high" }], analysis: sampleAnalysis };

const fakeGenerator = {
  generate: async ({ lead: l, analysis }: { lead: Lead; analysis: typeof sampleAnalysis }) => ({
    subject: `Sujet ${l.businessName}`,
    body: `Bonjour...\n\n— STOP`,
    wordCount: 42,
    usedFallback: false,
    observation: analysis.observation,
  }),
};

function fakeSender(throwFor?: string) {
  const sends: OutgoingEmail[] = [];
  const sender = {
    sends,
    send: async (email: OutgoingEmail): Promise<SendResult> => {
      if (email.to === throwFor) throw new Error("smtp down");
      sends.push(email);
      return { messageId: `<id-${email.to}>`, accepted: true, dryRun: false };
    },
  };
  return sender;
}

let dir: string;
let storeFile: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "b2b-pipeline-"));
  storeFile = join(dir, "outreach.csv");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function buildDeps(over: Partial<PipelineDeps> & { suppressed?: string[] }): PipelineDeps {
  const store = new OutreachStore(storeFile);
  const gate = new ComplianceGate(GATE_CFG, { records: store.load(), suppressed: new Set(over.suppressed ?? []) });
  return {
    leadSource: over.leadSource ?? fakeLeadSource([]),
    extractor: over.extractor ?? fakeExtractor({}),
    analyzer: over.analyzer ?? fakeAnalyzer(() => okOutcome),
    generator: over.generator ?? fakeGenerator,
    sender: over.sender ?? fakeSender(),
    store: over.store ?? store,
    gate: over.gate ?? gate,
  };
}

const RUN = { dryRun: false, minDelayMs: 0, maxDelayMs: 0 };

describe("Pipeline", () => {
  it("sends to every eligible lead and records them", async () => {
    const leads = [lead("Atlas", "https://atlas.ma"), lead("Amine", "https://amine.ma")];
    const deps = buildDeps({
      leadSource: fakeLeadSource(leads),
      extractor: fakeExtractor({ "https://atlas.ma": "contact@atlas.ma", "https://amine.ma": "info@amine.ma" }),
    });
    const summary = await new Pipeline(deps).run(RUN);

    expect(summary.sent).toBe(2);
    expect(new OutreachStore(storeFile).load().map((r) => r.email).sort()).toEqual(["contact@atlas.ma", "info@amine.ma"]);
  });

  it("skips a lead with no public email", async () => {
    const deps = buildDeps({
      leadSource: fakeLeadSource([lead("NoMail", "https://nomail.ma")]),
      extractor: fakeExtractor({ "https://nomail.ma": undefined }),
    });
    const summary = await new Pipeline(deps).run(RUN);
    expect(summary.sent).toBe(0);
    expect(summary.skipped.no_email).toBe(1);
  });

  it("skips a suppressed lead via the gate", async () => {
    const deps = buildDeps({
      leadSource: fakeLeadSource([lead("Atlas", "https://atlas.ma")]),
      extractor: fakeExtractor({ "https://atlas.ma": "stop@atlas.ma" }),
      suppressed: ["stop@atlas.ma"],
    });
    const summary = await new Pipeline(deps).run(RUN);
    expect(summary.skipped.suppressed).toBe(1);
  });

  it("skips when analysis finds nothing (AI would have nothing honest to say)", async () => {
    const deps = buildDeps({
      leadSource: fakeLeadSource([lead("Clean", "https://clean.ma")]),
      extractor: fakeExtractor({ "https://clean.ma": "hi@clean.ma" }),
      analyzer: fakeAnalyzer(() => ({ reachable: true, findings: [], analysis: null })),
    });
    const summary = await new Pipeline(deps).run(RUN);
    expect(summary.skipped.no_findings).toBe(1);
    expect(summary.sent).toBe(0);
  });

  it("dry-run previews without sending or writing the store", async () => {
    const sender = fakeSender();
    const deps = buildDeps({
      leadSource: fakeLeadSource([lead("Atlas", "https://atlas.ma")]),
      extractor: fakeExtractor({ "https://atlas.ma": "contact@atlas.ma" }),
      sender,
    });
    const summary = await new Pipeline(deps).run({ ...RUN, dryRun: true });

    expect(summary.previewed).toBe(1);
    expect(summary.sent).toBe(0);
    expect(sender.sends).toHaveLength(0);
    expect(new OutreachStore(storeFile).load()).toEqual([]); // no side effects
  });

  it("records a failed send and keeps going", async () => {
    const deps = buildDeps({
      leadSource: fakeLeadSource([lead("Atlas", "https://atlas.ma")]),
      extractor: fakeExtractor({ "https://atlas.ma": "boom@atlas.ma" }),
      sender: fakeSender("boom@atlas.ma"),
    });
    const summary = await new Pipeline(deps).run(RUN);

    expect(summary.failed).toBe(1);
    const records = new OutreachStore(storeFile).load();
    expect(records[0]).toMatchObject({ status: "failed", error: "smtp down" });
  });

  it("honors --limit", async () => {
    const leads = [lead("A", "https://a.ma"), lead("B", "https://b.ma"), lead("C", "https://c.ma")];
    const deps = buildDeps({
      leadSource: fakeLeadSource(leads),
      extractor: fakeExtractor({ "https://a.ma": "a@a.ma", "https://b.ma": "b@b.ma", "https://c.ma": "c@c.ma" }),
    });
    const summary = await new Pipeline(deps).run({ ...RUN, limit: 1 });
    expect(summary.processed).toBe(1);
    expect(summary.sent).toBe(1);
  });
});
