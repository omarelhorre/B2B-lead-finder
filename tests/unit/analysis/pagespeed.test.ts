import { describe, it, expect } from "vitest";
import { PageSpeedClient, pageSpeedFindings } from "../../../src/analysis/pagespeed.js";

function jsonFetch(status: number, body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as typeof fetch;
}

describe("PageSpeedClient.analyze", () => {
  it("parses performance score and LCP", async () => {
    const client = new PageSpeedClient({
      fetchImpl: jsonFetch(200, {
        lighthouseResult: {
          categories: { performance: { score: 0.4 } },
          audits: { "largest-contentful-paint": { numericValue: 3200 } },
        },
      }),
    });
    const result = await client.analyze("https://acme.ma");
    expect(result).toEqual({ strategy: "mobile", performanceScore: 0.4, lcpMs: 3200 });
  });

  it("returns null on an HTTP error", async () => {
    const client = new PageSpeedClient({ fetchImpl: jsonFetch(500, {}) });
    expect(await client.analyze("https://acme.ma")).toBeNull();
  });

  it("tolerates missing fields", async () => {
    const client = new PageSpeedClient({ fetchImpl: jsonFetch(200, { lighthouseResult: {} }) });
    expect(await client.analyze("https://acme.ma")).toEqual({ strategy: "mobile", performanceScore: null, lcpMs: null });
  });
});

describe("pageSpeedFindings", () => {
  it("flags low performance and high LCP", () => {
    const findings = pageSpeedFindings({ strategy: "mobile", performanceScore: 0.4, lcpMs: 3200 });
    expect(findings.map((f) => f.kind)).toEqual(["slow-performance", "slow-lcp"]);
    expect(findings[0]!.evidence).toContain("40/100");
  });

  it("escalates severity for very poor metrics", () => {
    const findings = pageSpeedFindings({ strategy: "mobile", performanceScore: 0.2, lcpMs: 5000 });
    expect(findings.every((f) => f.severity === "high")).toBe(true);
  });

  it("produces no findings for a healthy site", () => {
    expect(pageSpeedFindings({ strategy: "mobile", performanceScore: 0.95, lcpMs: 1200 })).toEqual([]);
  });
});
