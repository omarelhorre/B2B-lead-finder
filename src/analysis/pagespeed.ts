import type { SiteFinding } from "../ai/types.js";
import { logger } from "../utils/logger.js";

export type PageSpeedStrategy = "mobile" | "desktop";

export interface PageSpeedResult {
  strategy: PageSpeedStrategy;
  /** Lighthouse performance score in [0,1], or null if unavailable. */
  performanceScore: number | null;
  /** Largest Contentful Paint in milliseconds, or null. */
  lcpMs: number | null;
}

const ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

export interface PageSpeedClientOptions {
  apiKey?: string;
  timeoutMs?: number;
  strategy?: PageSpeedStrategy;
  fetchImpl?: typeof fetch;
}

/**
 * Minimal client for Google's free PageSpeed Insights API (no key required,
 * a key only raises rate limits). Returns null on any failure — performance
 * data is a nice-to-have, never a hard dependency of the pipeline.
 */
export class PageSpeedClient {
  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly strategy: PageSpeedStrategy;
  private readonly fetchImpl: typeof fetch;

  constructor(options: PageSpeedClientOptions = {}) {
    this.apiKey = options.apiKey || undefined;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.strategy = options.strategy ?? "mobile";
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async analyze(url: string): Promise<PageSpeedResult | null> {
    const params = new URLSearchParams({ url, strategy: this.strategy, category: "performance" });
    if (this.apiKey) params.set("key", this.apiKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(`${ENDPOINT}?${params.toString()}`, { signal: controller.signal });
      if (!res.ok) {
        logger.debug(`PageSpeed HTTP ${res.status} for ${url}`);
        return null;
      }
      const data = (await res.json()) as PageSpeedApiResponse;
      return this.parse(data);
    } catch (err) {
      logger.debug(`PageSpeed failed for ${url}`, err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private parse(data: PageSpeedApiResponse): PageSpeedResult {
    const lh = data.lighthouseResult;
    const score = lh?.categories?.performance?.score;
    const lcp = lh?.audits?.["largest-contentful-paint"]?.numericValue;
    return {
      strategy: this.strategy,
      performanceScore: typeof score === "number" ? score : null,
      lcpMs: typeof lcp === "number" ? lcp : null,
    };
  }
}

/** Convert PageSpeed metrics into honest, verifiable findings. */
export function pageSpeedFindings(result: PageSpeedResult): SiteFinding[] {
  const findings: SiteFinding[] = [];

  if (result.performanceScore !== null && result.performanceScore < 0.5) {
    const pct = Math.round(result.performanceScore * 100);
    findings.push({
      kind: "slow-performance",
      detail: `Le site obtient un score de performance faible sur ${result.strategy} (mesure Google PageSpeed).`,
      severity: result.performanceScore < 0.3 ? "high" : "medium",
      evidence: `Score performance ${pct}/100 (${result.strategy})`,
    });
  }

  if (result.lcpMs !== null && result.lcpMs > 2500) {
    const seconds = (result.lcpMs / 1000).toFixed(1);
    findings.push({
      kind: "slow-lcp",
      detail: "Le principal contenu de la page met du temps à s'afficher (LCP élevé).",
      severity: result.lcpMs > 4000 ? "high" : "medium",
      evidence: `LCP ≈ ${seconds}s (${result.strategy})`,
    });
  }

  return findings;
}

// --- Narrow shape of the PSI response we read ------------------------------
interface PageSpeedApiResponse {
  lighthouseResult?: {
    categories?: { performance?: { score?: number | null } };
    audits?: Record<string, { numericValue?: number } | undefined>;
  };
}
