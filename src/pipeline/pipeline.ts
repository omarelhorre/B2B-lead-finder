import type { SiteAnalysis } from "../ai/types.js";
import type { Lead, LeadSource } from "../leads/types.js";
import type { AnalysisOutcome } from "../analysis/analyzer.js";
import type { GeneratedEmail } from "../email/generator.js";
import type { OutgoingEmail, SendResult } from "../email/sender.js";
import type { NewOutreach } from "../tracking/outreach-store.js";
import type { OutreachRecord } from "../tracking/types.js";
import type { ComplianceGate } from "../compliance/gate.js";
import { emailDomain } from "../utils/validation.js";
import { randomDelay } from "../utils/sleep.js";
import { logger } from "../utils/logger.js";

// Structural deps so the pipeline is easy to unit-test with fakes.
export interface Extractor {
  extract(website: string): Promise<{ primary?: string }>;
}
export interface AnalyzerLike {
  analyze(lead: Lead): Promise<AnalysisOutcome>;
}
export interface GeneratorLike {
  generate(input: { lead: Lead; analysis: SiteAnalysis }): Promise<GeneratedEmail>;
}
export interface SenderLike {
  send(email: OutgoingEmail): Promise<SendResult>;
}
export interface StoreLike {
  append(entry: NewOutreach): OutreachRecord;
}
export interface Notifier {
  notify(event: PipelineEvent): Promise<void>;
}

export interface PipelineEvent {
  type: "sent" | "failed";
  lead: Lead;
  email: string;
  subject: string;
  observation: string;
  messageId?: string;
  error?: string;
}

export interface PipelineDeps {
  leadSource: LeadSource;
  extractor: Extractor;
  analyzer: AnalyzerLike;
  generator: GeneratorLike;
  sender: SenderLike;
  store: StoreLike;
  gate: ComplianceGate;
  notifier?: Notifier;
}

export interface PipelineOptions {
  dryRun: boolean;
  limit?: number;
  minDelayMs: number;
  maxDelayMs: number;
  signal?: AbortSignal;
}

export interface PipelineSummary {
  processed: number;
  sent: number;
  previewed: number;
  failed: number;
  skipped: Record<string, number>;
}

/**
 * Drives the outreach flow for every lead:
 *   extract email -> compliance gate -> analyze -> generate -> send -> record.
 *
 * The gate runs BEFORE the expensive analysis/AI steps so suppressed, capped,
 * or duplicate leads cost nothing. In dry-run, everything runs except the send
 * and the store write, so it produces no persistent side effects.
 */
export class Pipeline {
  constructor(private readonly deps: PipelineDeps) {}

  async run(options: PipelineOptions): Promise<PipelineSummary> {
    const summary: PipelineSummary = { processed: 0, sent: 0, previewed: 0, failed: 0, skipped: {} };
    const skip = (reason: string): void => {
      summary.skipped[reason] = (summary.skipped[reason] ?? 0) + 1;
    };

    for await (const lead of this.deps.leadSource.discover()) {
      if (options.signal?.aborted) {
        logger.warn("Aborted — stopping the pipeline.");
        break;
      }
      if (options.limit !== undefined && summary.processed >= options.limit) break;
      summary.processed++;

      // 1) Find a published contact address.
      const extraction = await this.deps.extractor.extract(lead.website);
      const email = extraction.primary;
      if (!email) {
        logger.info(`skip ${lead.businessName}: no public email found`);
        skip("no_email");
        continue;
      }

      // 2) Compliance gate (cheap) before any expensive analysis.
      const decision = this.deps.gate.check(lead, email);
      if (!decision.allowed) {
        logger.info(`skip ${lead.businessName} <${email}>: ${decision.reason}${decision.detail ? ` (${decision.detail})` : ""}`);
        skip(decision.reason ?? "gated");
        continue;
      }

      // 3) Analyze the site for a real, honest observation.
      const outcome = await this.deps.analyzer.analyze(lead);
      if (!outcome.analysis) {
        const reason = outcome.reachable ? "no_findings" : "unreachable";
        logger.info(`skip ${lead.businessName}: ${reason}`);
        skip(reason);
        continue;
      }

      // 4) Generate the French email (with guaranteed compliance footer).
      const drafted = await this.deps.generator.generate({ lead, analysis: outcome.analysis });

      if (options.dryRun) {
        logger.info(
          `[dry-run] ${lead.businessName} <${email}> — "${drafted.subject}" (${drafted.wordCount} words${drafted.usedFallback ? ", fallback" : ""})`,
        );
        this.deps.gate.commit(email); // keep cap/dedup preview realistic
        summary.previewed++;
        continue;
      }

      // 5) Send + record.
      await this.sendAndRecord(lead, email, drafted, outcome.analysis, summary);
      this.deps.gate.commit(email);

      await randomDelay(options.minDelayMs, options.maxDelayMs, options.signal).catch(() => {});
    }

    return summary;
  }

  private async sendAndRecord(
    lead: Lead,
    email: string,
    drafted: GeneratedEmail,
    analysis: SiteAnalysis,
    summary: PipelineSummary,
  ): Promise<void> {
    const domain = emailDomain(email) ?? "";
    const base = {
      businessName: lead.businessName,
      website: lead.website,
      email,
      domain,
      country: lead.country ?? "",
      observation: analysis.observation,
      subject: drafted.subject,
    };

    try {
      const res = await this.deps.sender.send({ to: email, subject: drafted.subject, text: drafted.body });
      this.deps.store.append({
        ...base,
        status: "sent",
        messageId: res.messageId,
        sentAt: new Date().toISOString(),
        repliedAt: "",
        error: "",
      });
      summary.sent++;
      logger.success(`sent to ${email} (${lead.businessName})`);
      await this.deps.notifier?.notify({ type: "sent", lead, email, subject: drafted.subject, observation: analysis.observation, messageId: res.messageId });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.deps.store.append({
        ...base,
        status: "failed",
        messageId: "",
        sentAt: new Date().toISOString(),
        repliedAt: "",
        error: message,
      });
      summary.failed++;
      logger.error(`send failed for ${email} (${lead.businessName})`, message);
      await this.deps.notifier?.notify({ type: "failed", lead, email, subject: drafted.subject, observation: analysis.observation, error: message });
    }
  }
}
