import { describe, it, expect } from "vitest";
import { SiteChecker } from "../../../src/analysis/site-checker.js";

interface Route {
  status?: number;
  contentType?: string;
  body?: string;
}

function fakeFetch(routes: Record<string, Route>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    const r = routes[url];
    if (!r) return new Response("nope", { status: 404, headers: { "content-type": "text/html" } });
    return new Response(r.body ?? "", {
      status: r.status ?? 200,
      headers: { "content-type": r.contentType ?? "text/html; charset=utf-8" },
    });
  }) as typeof fetch;
}

const GOOD_HTML = `<html><head>
  <title>Boulangerie Atlas</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="La meilleure boulangerie de Casablanca">
</head><body>
  <a href="tel:+212600000000">Appelez-nous</a>
  <footer>© 2026 Boulangerie Atlas</footer>
</body></html>`;

const NOW = new Date("2026-07-10T00:00:00Z");

describe("SiteChecker", () => {
  it("reports no findings for a healthy HTTPS site", async () => {
    const checker = new SiteChecker({ now: NOW, fetchImpl: fakeFetch({ "https://acme.ma/": { body: GOOD_HTML } }) });
    const result = await checker.check("acme.ma");
    expect(result.reachable).toBe(true);
    expect(result.secure).toBe(true);
    expect(result.findings).toEqual([]);
  });

  it("falls back to HTTP and flags the insecure connection plus missing basics", async () => {
    const html = "<html><head></head><body><p>© 2019 Vieux Site</p></body></html>";
    const checker = new SiteChecker({
      now: NOW,
      fetchImpl: fakeFetch({ "http://acme.ma/": { body: html } }), // https route 404s
    });
    const result = await checker.check("acme.ma");
    expect(result.secure).toBe(false);
    const kinds = result.findings.map((f) => f.kind).sort();
    expect(kinds).toEqual(
      ["missing-meta-description", "missing-title", "missing-viewport", "no-cta", "no-https", "old-copyright"].sort(),
    );
  });

  it("flags a missing clickable phone when other CTAs exist", async () => {
    const html = `<html><head><title>x</title><meta name="viewport" content="w">
      <meta name="description" content="d"></head>
      <body><a href="mailto:c@acme.ma">Contactez-nous</a><footer>© 2026</footer></body></html>`;
    const checker = new SiteChecker({ now: NOW, fetchImpl: fakeFetch({ "https://acme.ma/": { body: html } }) });
    const result = await checker.check("acme.ma");
    expect(result.findings.map((f) => f.kind)).toEqual(["no-clickable-phone"]);
  });

  it("reports unreachable when neither scheme responds", async () => {
    const checker = new SiteChecker({ now: NOW, fetchImpl: fakeFetch({}) });
    const result = await checker.check("acme.ma");
    expect(result).toMatchObject({ reachable: false, secure: false, findings: [] });
  });

  it("does not flag a copyright that is only one year old", async () => {
    const html = `<html><head><title>x</title><meta name="viewport" content="w">
      <meta name="description" content="d"></head><body><a href="tel:+2126">Appeler</a>
      <footer>© 2025 Acme</footer></body></html>`;
    const checker = new SiteChecker({ now: NOW, fetchImpl: fakeFetch({ "https://acme.ma/": { body: html } }) });
    const result = await checker.check("acme.ma");
    expect(result.findings).toEqual([]);
  });
});
