import * as cheerio from "cheerio";
import { logger } from "../utils/logger.js";
import { emailDomain, isRoleAddress, normalizeEmail, siteDomain, toUrl } from "../utils/validation.js";
import { RobotsChecker } from "./robots.js";

/** Contact-ish pages to probe, in priority order (homepage first). */
export const DEFAULT_CONTACT_PATHS = [
  "/",
  "/contact",
  "/contactez-nous",
  "/contact-us",
  "/nous-contacter",
  "/about",
  "/a-propos",
  "/mentions-legales",
] as const;

/** Domains that host boilerplate/vendor emails we never want to contact. */
const NOISE_DOMAINS = new Set([
  "example.com",
  "example.org",
  "sentry.io",
  "wixpress.com",
  "wix.com",
  "godaddy.com",
  "squarespace.com",
  "domain.com",
  "email.com",
  "yourdomain.com",
]);

// Global email scanner for free text. Trailing punctuation is trimmed later.
const EMAIL_SCAN_RE = /[a-z0-9!#$%&'*+/=?^_`{|}~.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;

export interface EmailExtractorOptions {
  userAgent?: string;
  timeoutMs?: number;
  maxPages?: number;
  paths?: readonly string[];
  respectRobots?: boolean;
  fetchImpl?: typeof fetch;
  /** Inject a pre-built robots checker (tests); otherwise one is created. */
  robots?: RobotsChecker;
}

export interface ExtractionResult {
  website: string;
  emails: string[];
  /** Best single pick (role/same-domain preferred), if any. */
  primary?: string;
  pagesFetched: string[];
  pagesBlocked: string[];
}

const DEFAULT_UA = "b2b-lead-finder/0.1 (+contact via website)";

export class EmailExtractor {
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly maxPages: number;
  private readonly paths: readonly string[];
  private readonly respectRobots: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly robots: RobotsChecker;

  constructor(options: EmailExtractorOptions = {}) {
    this.userAgent = options.userAgent ?? DEFAULT_UA;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.maxPages = options.maxPages ?? 4;
    this.paths = options.paths ?? DEFAULT_CONTACT_PATHS;
    this.respectRobots = options.respectRobots ?? true;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.robots =
      options.robots ?? new RobotsChecker({ userAgent: this.userAgent, timeoutMs: this.timeoutMs, fetchImpl: this.fetchImpl });
  }

  async extract(website: string): Promise<ExtractionResult> {
    const base = toUrl(website);
    if (!base) {
      return { website, emails: [], pagesFetched: [], pagesBlocked: [] };
    }

    const found = new Set<string>();
    const pagesFetched: string[] = [];
    const pagesBlocked: string[] = [];

    const candidates = this.candidateUrls(base);
    for (const url of candidates) {
      if (pagesFetched.length >= this.maxPages) break;

      if (this.respectRobots && !(await this.robots.isAllowed(url))) {
        pagesBlocked.push(url);
        logger.debug(`robots.txt disallows ${url}; skipping`);
        continue;
      }

      const html = await this.fetchHtml(url);
      if (html === null) continue;
      pagesFetched.push(url);
      for (const email of this.parseEmails(html)) found.add(email);
    }

    const emails = this.prioritize([...found], siteDomain(website));
    return { website, emails, primary: emails[0], pagesFetched, pagesBlocked };
  }

  /** Unique absolute URLs for the configured paths, capped at maxPages. */
  private candidateUrls(base: URL): string[] {
    const seen = new Set<string>();
    const urls: string[] = [];
    for (const p of this.paths) {
      const u = new URL(p, base.origin).toString();
      if (!seen.has(u)) {
        seen.add(u);
        urls.push(u);
      }
    }
    return urls;
  }

  private async fetchHtml(url: string): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(url, {
        signal: controller.signal,
        redirect: "follow",
        headers: { "user-agent": this.userAgent, accept: "text/html,application/xhtml+xml" },
      });
      if (!res.ok) {
        logger.debug(`fetch ${url} -> HTTP ${res.status}`);
        return null;
      }
      const ct = res.headers.get("content-type") ?? "";
      if (!ct.includes("html")) {
        logger.debug(`fetch ${url} -> non-HTML content-type "${ct}"; skipping`);
        return null;
      }
      return await res.text();
    } catch (err) {
      logger.debug(`fetch ${url} failed`, err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Extract normalized emails from mailto: links and visible/source text. */
  parseEmails(html: string): string[] {
    const out = new Set<string>();
    const $ = cheerio.load(html);

    // 1) mailto: links — the most reliable signal.
    $('a[href^="mailto:"]').each((_, el) => {
      const href = $(el).attr("href") ?? "";
      const raw = decodeURIComponent(href.slice("mailto:".length).split("?")[0] ?? "");
      this.collect(raw, out);
    });

    // 2) Free-text scan across the whole document.
    const text = $.root().text();
    const matches = text.match(EMAIL_SCAN_RE) ?? [];
    for (const m of matches) this.collect(m, out);

    return [...out];
  }

  private collect(raw: string, out: Set<string>): void {
    // Trim trailing dots/punctuation the scanner may have grabbed.
    const cleaned = raw.trim().replace(/[.,;:)\]}>"']+$/, "");
    const email = normalizeEmail(cleaned);
    if (!email) return;
    if (/\.(png|jpe?g|gif|svg|webp|css|js)$/i.test(email)) return; // asset-name false positives
    const domain = emailDomain(email);
    if (domain && NOISE_DOMAINS.has(domain)) return;
    out.add(email);
  }

  /** Role addresses first, then same-domain as the site, then the rest. */
  private prioritize(emails: string[], site: string | null): string[] {
    return emails.slice().sort((a, b) => score(b, site) - score(a, site) || a.localeCompare(b));
  }
}

function score(email: string, site: string | null): number {
  let s = 0;
  if (isRoleAddress(email)) s += 4;
  if (site && emailDomain(email) === site) s += 2;
  return s;
}
