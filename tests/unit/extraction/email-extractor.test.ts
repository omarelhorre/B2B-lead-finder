import { describe, it, expect } from "vitest";
import { EmailExtractor } from "../../../src/extraction/email-extractor.js";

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

describe("EmailExtractor.parseEmails", () => {
  const extractor = new EmailExtractor();

  it("collects mailto: and free-text emails, filtering noise and assets", () => {
    const html = `
      <html><body>
        <a href="mailto:Contact@Acme.MA?subject=Bonjour">Écrivez-nous</a>
        <p>Ou par email : info@acme.ma.</p>
        <img src="logo@2x.png">
        <p>partenaire@wixpress.com</p>
        <p>Devis : sales@acme.ma,</p>
      </body></html>`;
    const emails = extractor.parseEmails(html).sort();
    expect(emails).toEqual(["contact@acme.ma", "info@acme.ma", "sales@acme.ma"]);
  });
});

describe("EmailExtractor.extract", () => {
  const base = "https://acme.ma";

  it("fetches candidate pages and prioritizes role/same-domain addresses", async () => {
    const fetchImpl = fakeFetch({
      "https://acme.ma/robots.txt": { body: "User-agent: *\nDisallow:" },
      "https://acme.ma/": { body: "<p>info@acme.ma</p>" },
      "https://acme.ma/contact": { body: '<a href="mailto:contact@acme.ma">mail</a><p>noise@wixpress.com</p>' },
    });
    const extractor = new EmailExtractor({ fetchImpl });
    const result = await extractor.extract(base);

    expect(result.emails).toEqual(expect.arrayContaining(["contact@acme.ma", "info@acme.ma"]));
    expect(result.emails).not.toContain("noise@wixpress.com");
    // Both are role addresses on the site domain; tie broken alphabetically.
    expect(result.primary).toBe("contact@acme.ma");
    expect(result.pagesFetched).toContain("https://acme.ma/contact");
  });

  it("respects robots.txt and does not fetch disallowed pages", async () => {
    const fetchImpl = fakeFetch({
      "https://acme.ma/robots.txt": { body: "User-agent: *\nDisallow: /contact" },
      "https://acme.ma/": { body: "<p>info@acme.ma</p>" },
      "https://acme.ma/contact": { body: '<a href="mailto:secret@acme.ma">mail</a>' },
    });
    const extractor = new EmailExtractor({ fetchImpl });
    const result = await extractor.extract(base);

    expect(result.emails).toContain("info@acme.ma");
    expect(result.emails).not.toContain("secret@acme.ma");
    expect(result.pagesBlocked).toContain("https://acme.ma/contact");
  });

  it("ignores non-HTML responses", async () => {
    const fetchImpl = fakeFetch({
      "https://acme.ma/robots.txt": { body: "User-agent: *\nDisallow:" },
      "https://acme.ma/": { body: "info@acme.ma", contentType: "application/json" },
    });
    const extractor = new EmailExtractor({ fetchImpl });
    const result = await extractor.extract(base);
    expect(result.emails).toEqual([]);
  });

  it("returns empty for an unparseable website", async () => {
    const extractor = new EmailExtractor({ fetchImpl: fakeFetch({}) });
    const result = await extractor.extract("::::not a url");
    expect(result.emails).toEqual([]);
    expect(result.pagesFetched).toEqual([]);
  });
});
