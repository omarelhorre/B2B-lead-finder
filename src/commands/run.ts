import type { CommandContext } from "../index.js";
import { loadConfig } from "../config/loader.js";
import { paths } from "../config/paths.js";
import { logger } from "../utils/logger.js";
import { emailDomain } from "../utils/validation.js";
import { createProvider } from "../ai/provider.js";
import { createLeadSource } from "../leads/factory.js";
import { EmailExtractor } from "../extraction/email-extractor.js";
import { SiteChecker } from "../analysis/site-checker.js";
import { PageSpeedClient } from "../analysis/pagespeed.js";
import { Analyzer } from "../analysis/analyzer.js";
import { EmailGenerator } from "../email/generator.js";
import { EmailSender } from "../email/sender.js";
import { checkDeliverability } from "../email/deliverability.js";
import { OutreachStore } from "../tracking/outreach-store.js";
import { SuppressionList } from "../tracking/suppression.js";
import { ComplianceGate } from "../compliance/gate.js";
import { Pipeline } from "../pipeline/pipeline.js";

export default {
  summary: "Run the outreach pipeline",
  async run(ctx: CommandContext): Promise<void> {
    const { env } = loadConfig();
    const dryRun = ctx.flags["dry-run"] === true;
    const limit = typeof ctx.flags["limit"] === "string" ? Number(ctx.flags["limit"]) : undefined;
    const usePageSpeed = ctx.flags["pagespeed"] === true;

    const provider = createProvider(env);

    // --- Assemble the pipeline dependencies ---------------------------------
    const leadSource = createLeadSource({ filePath: paths.leads });
    const extractor = new EmailExtractor();
    const analyzer = new Analyzer({
      checker: new SiteChecker(),
      provider,
      pagespeed: usePageSpeed ? new PageSpeedClient({ apiKey: env.PAGESPEED_API_KEY }) : undefined,
    });
    const generator = new EmailGenerator(provider, {
      sender: { name: env.SENDER_NAME, company: env.SENDER_COMPANY, email: env.SENDER_EMAIL, phone: env.SENDER_PHONE || undefined },
      socialProof: env.SENDER_SOCIAL_PROOF,
      callWindow: env.CALL_WINDOW,
      maxWords: env.MAX_WORDS,
    });
    const sender = new EmailSender({
      fromName: env.SENDER_NAME,
      fromEmail: env.SENDER_EMAIL,
      replyTo: env.SENDER_REPLY_TO,
      smtp: { host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, user: env.SMTP_USER, pass: env.SMTP_PASS },
      dryRun,
    });
    const store = new OutreachStore(paths.outreach);
    const suppression = new SuppressionList(paths.suppression);
    const gate = new ComplianceGate(
      {
        allowedCountries: env.ALLOWED_COUNTRIES,
        dailyCap: env.DAILY_CAP,
        warmupStart: env.WARMUP_START,
        warmupIncrement: env.WARMUP_INCREMENT,
        perDomainCap: env.PER_DOMAIN_CAP,
      },
      { records: store.load(), suppressed: suppression.emails() },
    );

    // --- Pre-flight checks --------------------------------------------------
    logger.info(`Run starting: provider=${provider.name}, dryRun=${dryRun}, dailyCap(today)=${gate.dailyCap}, remaining=${gate.remainingToday}`);
    await this.preflight(env, sender, dryRun);

    // --- Graceful shutdown --------------------------------------------------
    const controller = new AbortController();
    const onSignal = () => {
      logger.warn("Signal received — finishing the current lead then stopping.");
      controller.abort();
    };
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);

    // --- Run ----------------------------------------------------------------
    const pipeline = new Pipeline({ leadSource, extractor, analyzer, generator, sender, store, gate });
    try {
      const summary = await pipeline.run({
        dryRun,
        limit,
        minDelayMs: env.MIN_DELAY_MS,
        maxDelayMs: env.MAX_DELAY_MS,
        signal: controller.signal,
      });
      this.report(summary, dryRun);
    } finally {
      process.removeListener("SIGINT", onSignal);
      process.removeListener("SIGTERM", onSignal);
    }
  },

  async preflight(env: ReturnType<typeof loadConfig>["env"], sender: EmailSender, dryRun: boolean): Promise<void> {
    const domain = emailDomain(env.SENDER_EMAIL);
    if (domain) {
      const report = await checkDeliverability(domain, { dkimSelector: env.DKIM_SELECTOR });
      const flag = (ok: boolean) => (ok ? "ok" : "MISSING");
      logger.info(`Deliverability for ${domain}: SPF=${flag(report.spf.found)} DKIM=${flag(report.dkim.found)} DMARC=${flag(report.dmarc.found)}`);
      if (!report.ok) logger.warn("SPF and/or DMARC are missing — emails may land in spam. Configure DNS before sending at scale.");
    }
    if (!dryRun) {
      const ok = await sender.verify();
      if (!ok) logger.warn("SMTP verify failed — check SMTP_HOST/PORT/credentials. Sends will likely fail.");
    }
  },

  report(summary: { processed: number; sent: number; previewed: number; failed: number; skipped: Record<string, number> }, dryRun: boolean): void {
    const skips = Object.entries(summary.skipped)
      .map(([k, v]) => `${k}=${v}`)
      .join(", ");
    logger.info("──────── Run summary ────────");
    logger.info(`processed: ${summary.processed}`);
    if (dryRun) logger.info(`previewed: ${summary.previewed}`);
    else logger.info(`sent: ${summary.sent}, failed: ${summary.failed}`);
    logger.info(`skipped: ${skips || "none"}`);
  },
} as const;
