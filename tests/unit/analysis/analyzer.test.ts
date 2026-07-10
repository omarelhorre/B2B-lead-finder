import { describe, it, expect, vi } from "vitest";
import { Analyzer } from "../../../src/analysis/analyzer.js";
import { SiteChecker } from "../../../src/analysis/site-checker.js";
import { PageSpeedClient } from "../../../src/analysis/pagespeed.js";
import type { AIProvider } from "../../../src/ai/types.js";
import type { Lead } from "../../../src/leads/types.js";
import { sampleAnalysis } from "../../fixtures/ai.js";

const NOW = new Date("2026-07-10T00:00:00Z");
const lead: Lead = { businessName: "Acme", website: "acme.ma", country: "MA", source: "csv" };

function htmlFetch(routes: Record<string, string>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    const body = routes[url];
    if (body === undefined) return new Response("nope", { status: 404, headers: { "content-type": "text/html" } });
    return new Response(body, { status: 200, headers: { "content-type": "text/html" } });
  }) as typeof fetch;
}

const GOOD = `<html><head><title>Acme</title><meta name="viewport" content="w">
  <meta name="description" content="d"></head><body><a href="tel:+2126">Appeler</a>
  <footer>© 2026</footer></body></html>`;

function fakeProvider(spy?: () => void): AIProvider {
  return {
    name: "fake",
    analyzeSite: async () => {
      spy?.();
      return sampleAnalysis;
    },
    draftEmail: async () => ({ subject: "", body: "", wordCount: 0 }),
  };
}

describe("Analyzer", () => {
  it("returns the AI observation when there are real findings", async () => {
    const checker = new SiteChecker({ now: NOW, fetchImpl: htmlFetch({ "http://acme.ma/": "<html><body>rien</body></html>" }) });
    const spy = vi.fn();
    const analyzer = new Analyzer({ checker, provider: fakeProvider(spy) });

    const outcome = await analyzer.analyze(lead);
    expect(outcome.reachable).toBe(true);
    expect(outcome.findings.length).toBeGreaterThan(0);
    expect(outcome.analysis).toEqual(sampleAnalysis);
    expect(spy).toHaveBeenCalledOnce();
  });

  it("skips (analysis=null) and does NOT call the AI when there are no findings", async () => {
    const checker = new SiteChecker({ now: NOW, fetchImpl: htmlFetch({ "https://acme.ma/": GOOD }) });
    const spy = vi.fn();
    const analyzer = new Analyzer({ checker, provider: fakeProvider(spy) });

    const outcome = await analyzer.analyze(lead);
    expect(outcome.findings).toEqual([]);
    expect(outcome.analysis).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("skips an unreachable site without calling the AI", async () => {
    const checker = new SiteChecker({ now: NOW, fetchImpl: htmlFetch({}) });
    const spy = vi.fn();
    const analyzer = new Analyzer({ checker, provider: fakeProvider(spy) });

    const outcome = await analyzer.analyze(lead);
    expect(outcome).toMatchObject({ reachable: false, analysis: null });
    expect(spy).not.toHaveBeenCalled();
  });

  it("augments findings with PageSpeed data when provided", async () => {
    const checker = new SiteChecker({ now: NOW, fetchImpl: htmlFetch({ "https://acme.ma/": GOOD }) });
    const pagespeed = new PageSpeedClient({
      fetchImpl: (async () =>
        new Response(JSON.stringify({ lighthouseResult: { categories: { performance: { score: 0.3 } } } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })) as typeof fetch,
    });
    const spy = vi.fn();
    const analyzer = new Analyzer({ checker, provider: fakeProvider(spy), pagespeed });

    const outcome = await analyzer.analyze(lead);
    expect(outcome.findings.map((f) => f.kind)).toContain("slow-performance");
    expect(spy).toHaveBeenCalledOnce();
  });
});
