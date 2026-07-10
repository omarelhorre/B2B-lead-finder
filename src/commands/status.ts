import type { CommandContext } from "../index.js";
import { loadConfig } from "../config/loader.js";
import { paths } from "../config/paths.js";
import { OutreachStore } from "../tracking/outreach-store.js";
import { SuppressionList } from "../tracking/suppression.js";
import { ComplianceGate } from "../compliance/gate.js";

export default {
  summary: "Show outreach stats from data/outreach.csv",
  async run(_ctx: CommandContext): Promise<void> {
    const { env } = loadConfig();
    const store = new OutreachStore(paths.outreach);
    const suppression = new SuppressionList(paths.suppression);

    const records = store.load();
    const counts = store.countByStatus();
    const total = records.length;

    const gate = new ComplianceGate(
      {
        allowedCountries: env.ALLOWED_COUNTRIES,
        dailyCap: env.DAILY_CAP,
        warmupStart: env.WARMUP_START,
        warmupIncrement: env.WARMUP_INCREMENT,
        perDomainCap: env.PER_DOMAIN_CAP,
      },
      { records, suppressed: suppression.emails() },
    );

    const contacted = counts.sent + counts.replied + counts.opted_out + counts.bounced;
    const replyRate = contacted > 0 ? ((counts.replied / contacted) * 100).toFixed(1) : "0.0";

    const out = process.stdout;
    out.write("\n  B2B Lead Finder — status\n");
    out.write("  ─────────────────────────\n");
    row(out, "Total records", total);
    row(out, "  sent", counts.sent);
    row(out, "  replied", `${counts.replied}  (${replyRate}% of contacted)`);
    row(out, "  opted-out (STOP)", counts.opted_out);
    row(out, "  bounced", counts.bounced);
    row(out, "  failed", counts.failed);
    out.write("  ─────────────────────────\n");
    row(out, "Suppression list", suppression.entries().length);
    row(out, "Today's cap (warm-up)", gate.dailyCap);
    row(out, "Remaining today", gate.remainingToday);
    out.write("\n");
  },
} as const;

function row(out: NodeJS.WriteStream, label: string, value: string | number): void {
  out.write(`  ${label.padEnd(24)} ${value}\n`);
}
