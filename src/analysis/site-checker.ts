import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";
import type { SiteFinding } from "../ai/types.js";
import { toUrl } from "../utils/validation.js";
import { logger } from "../utils/logger.js";

export interface SiteCheckerOptions {
  userAgent?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Injectable clock for deterministic copyright-year checks. */
  now?: Date;
}

export interface SiteCheckResult {
  reachable: boolean;
  finalUrl?: string;
  secure: boolean;
  findings: SiteFinding[];
}

interface FetchedPage {
  html: string;
  finalUrl: string;
  secure: boolean;
}

const DEFAULT_UA = "b2b-lead-finder/0.1 (+contact via website)";

/** French/English call-to-action cues we look for on the homepage. */
const CTA_KEYWORDS = [
  "contact",
  "contactez",
  "devis",
  "appeler",
  "appelez",
  "réserver",
  "reserver",
  "réservation",
  "reservation",
  "commander",
  "rendez-vous",
  "prendre rendez",
  "demander",
];

export class SiteChecker {
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly now: Date;

  constructor(options: SiteCheckerOptions = {}) {
    this.userAgent = options.userAgent ?? DEFAULT_UA;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? new Date();
  }

  async check(website: string): Promise<SiteCheckResult> {
    const page = await this.fetchHomepage(website);
    if (!page) return { reachable: false, secure: false, findings: [] };

    const $ = cheerio.load(page.html);
    const findings: SiteFinding[] = [];

    if (!page.secure) {
      findings.push({
        kind: "no-https",
        detail: "Le site n'est pas servi en HTTPS : la connexion n'est pas sécurisée.",
        severity: "high",
        evidence: page.finalUrl,
      });
    }

    findings.push(...this.metaFindings($));
    const cta = this.ctaFindings($);
    findings.push(...cta);

    return { reachable: true, finalUrl: page.finalUrl, secure: page.secure, findings };
  }

  private metaFindings($: CheerioAPI): SiteFinding[] {
    const findings: SiteFinding[] = [];

    if (!$("head title").text().trim()) {
      findings.push({
        kind: "missing-title",
        detail: "La page d'accueil n'a pas de balise <title> (pénalisant pour le référencement).",
        severity: "medium",
      });
    }

    if (!$('meta[name="viewport"]').attr("content")) {
      findings.push({
        kind: "missing-viewport",
        detail: "Aucune balise meta viewport : le site s'affiche mal sur mobile.",
        severity: "high",
      });
    }

    if (!$('meta[name="description"]').attr("content")?.trim()) {
      findings.push({
        kind: "missing-meta-description",
        detail: "Pas de meta description : l'extrait affiché par Google est moins engageant.",
        severity: "low",
      });
    }

    const stale = this.staleCopyright($);
    if (stale) findings.push(stale);

    return findings;
  }

  /** Detect a footer copyright year that is meaningfully out of date. */
  private staleCopyright($: CheerioAPI): SiteFinding | undefined {
    const text = $.root().text();
    const currentYear = this.now.getUTCFullYear();
    const years: number[] = [];
    // Match years near a © / "copyright" mention.
    const re = /(?:©|copyright|&copy;)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/gi;
    for (const m of text.matchAll(re)) {
      const y = Number(m[1]);
      if (y >= 2000 && y <= currentYear + 1) years.push(y);
    }
    if (years.length === 0) return undefined;
    const newest = Math.max(...years);
    if (newest < currentYear - 1) {
      return {
        kind: "old-copyright",
        detail: "Le pied de page affiche une année de copyright dépassée : le site paraît à l'abandon.",
        severity: "low",
        evidence: `© ${newest}`,
      };
    }
    return undefined;
  }

  private ctaFindings($: CheerioAPI): SiteFinding[] {
    const findings: SiteFinding[] = [];
    const hasTel = $('a[href^="tel:"]').length > 0;
    const hasMailto = $('a[href^="mailto:"]').length > 0;

    const text = $("body").text().toLowerCase();
    const hasKeyword = CTA_KEYWORDS.some((k) => text.includes(k));

    if (!hasTel && !hasMailto && !hasKeyword) {
      findings.push({
        kind: "no-cta",
        detail: "Aucun appel à l'action visible (contact, devis, réservation, téléphone).",
        severity: "medium",
      });
    } else if (!hasTel) {
      findings.push({
        kind: "no-clickable-phone",
        detail: "Aucun numéro de téléphone cliquable (lien tel:) : difficile d'appeler depuis un mobile.",
        severity: "low",
      });
    }

    return findings;
  }

  /** Try HTTPS first; fall back to HTTP. Report whether the served page is secure. */
  private async fetchHomepage(website: string): Promise<FetchedPage | null> {
    const url = toUrl(website);
    if (!url) return null;

    const httpsUrl = `https://${url.host}${url.pathname}`;
    const httpUrl = `http://${url.host}${url.pathname}`;

    const viaHttps = await this.fetchHtml(httpsUrl);
    if (viaHttps) {
      const secure = viaHttps.finalUrl.startsWith("https:");
      return { ...viaHttps, secure };
    }

    const viaHttp = await this.fetchHtml(httpUrl);
    if (viaHttp) return { ...viaHttp, secure: false };

    return null;
  }

  private async fetchHtml(url: string): Promise<{ html: string; finalUrl: string } | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(url, {
        signal: controller.signal,
        redirect: "follow",
        headers: { "user-agent": this.userAgent, accept: "text/html,application/xhtml+xml" },
      });
      if (!res.ok) return null;
      const ct = res.headers.get("content-type") ?? "";
      if (!ct.includes("html")) return null;
      return { html: await res.text(), finalUrl: res.url || url };
    } catch (err) {
      logger.debug(`site-checker fetch ${url} failed`, err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
