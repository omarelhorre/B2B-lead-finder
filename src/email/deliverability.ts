import { resolveTxt as dnsResolveTxt } from "node:dns/promises";

export interface RecordCheck {
  found: boolean;
  record?: string;
  detail?: string;
}

export interface DeliverabilityReport {
  domain: string;
  spf: RecordCheck;
  dkim: RecordCheck;
  dmarc: RecordCheck;
  /** True only when SPF and DMARC are present (DKIM selector is optional). */
  ok: boolean;
}

/** Resolve TXT records for a name; injectable for tests. */
export type TxtResolver = (hostname: string) => Promise<string[][]>;

export interface DeliverabilityOptions {
  /** DKIM selector to probe (e.g. "default", "mail", "google"). */
  dkimSelector?: string;
  resolveTxt?: TxtResolver;
}

async function lookup(resolve: TxtResolver, name: string, marker: RegExp): Promise<RecordCheck> {
  try {
    const records = await resolve(name);
    // Each TXT record can be split into chunks; join them.
    const joined = records.map((chunks) => chunks.join(""));
    const match = joined.find((r) => marker.test(r));
    if (match) return { found: true, record: match };
    return { found: false, detail: `No matching TXT record at ${name}` };
  } catch (err) {
    return { found: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Check the sending domain's SPF, DKIM, and DMARC DNS records. This is a
 * pre-flight advisory — it never blocks sending, it just warns when the domain
 * isn't set up for good deliverability.
 */
export async function checkDeliverability(domain: string, options: DeliverabilityOptions = {}): Promise<DeliverabilityReport> {
  const resolve = options.resolveTxt ?? ((name) => dnsResolveTxt(name));
  const selector = options.dkimSelector ?? "default";

  const [spf, dkim, dmarc] = await Promise.all([
    lookup(resolve, domain, /v=spf1/i),
    lookup(resolve, `${selector}._domainkey.${domain}`, /v=DKIM1|k=/i),
    lookup(resolve, `_dmarc.${domain}`, /v=DMARC1/i),
  ]);

  return { domain, spf, dkim, dmarc, ok: spf.found && dmarc.found };
}
