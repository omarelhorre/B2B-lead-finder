import type { AIProvider, SiteAnalysis, SiteContext, SiteFinding } from "../ai/types.js";
import type { Lead } from "../leads/types.js";
import { logger } from "../utils/logger.js";
import { pageSpeedFindings, PageSpeedClient } from "./pagespeed.js";
import { SiteChecker } from "./site-checker.js";

export interface AnalyzerDeps {
  checker: SiteChecker;
  provider: AIProvider;
  /** Optional — performance data augments findings but is never required. */
  pagespeed?: PageSpeedClient;
}

export interface AnalysisOutcome {
  reachable: boolean;
  findings: SiteFinding[];
  /**
   * The chosen honest observation, or null when there is nothing real to say
   * (no findings, or the site is unreachable). A null analysis means: skip this
   * lead — we never fabricate a reason to reach out.
   */
  analysis: SiteAnalysis | null;
  finalUrl?: string;
}

/**
 * Orchestrates the analysis stage: run the manual checks (+ optional PageSpeed),
 * collect verified findings, and — only if there is at least one — ask the AI to
 * pick the single most impactful, honest observation.
 */
export class Analyzer {
  constructor(private readonly deps: AnalyzerDeps) {}

  async analyze(lead: Lead): Promise<AnalysisOutcome> {
    const site = await this.deps.checker.check(lead.website);
    if (!site.reachable) {
      logger.debug(`Site unreachable, skipping analysis: ${lead.website}`);
      return { reachable: false, findings: [], analysis: null };
    }

    const findings: SiteFinding[] = [...site.findings];

    if (this.deps.pagespeed) {
      const target = site.finalUrl ?? lead.website;
      const ps = await this.deps.pagespeed.analyze(target);
      if (ps) findings.push(...pageSpeedFindings(ps));
    }

    if (findings.length === 0) {
      // Nothing real to point out — do not invent a reason to email.
      return { reachable: true, findings, analysis: null, finalUrl: site.finalUrl };
    }

    const context: SiteContext = { business: toBusiness(lead), findings };
    const analysis = await this.deps.provider.analyzeSite(context);
    return { reachable: true, findings, analysis, finalUrl: site.finalUrl };
  }
}

function toBusiness(lead: Lead) {
  return {
    name: lead.businessName,
    website: lead.website,
    country: lead.country ?? "",
    city: lead.city,
    niche: lead.niche,
  };
}
