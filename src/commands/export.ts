import { writeFileSync } from "node:fs";
import { stringify } from "csv-stringify/sync";
import type { CommandContext } from "../index.js";
import { paths } from "../config/paths.js";
import { logger } from "../utils/logger.js";
import { OutreachStore, outreachToRow } from "../tracking/outreach-store.js";
import { OUTREACH_COLUMNS, isOutreachStatus } from "../tracking/types.js";

export default {
  summary: "Export filtered outreach data",
  async run(ctx: CommandContext): Promise<void> {
    const statusFilter = typeof ctx.flags["status"] === "string" ? ctx.flags["status"] : undefined;
    const outFile = typeof ctx.flags["out"] === "string" ? ctx.flags["out"] : undefined;
    const format = ctx.flags["format"] === "json" ? "json" : "csv";

    if (statusFilter && !isOutreachStatus(statusFilter)) {
      logger.error(`Unknown status "${statusFilter}". Use one of: sent, replied, bounced, failed, opted_out`);
      return;
    }

    const records = new OutreachStore(paths.outreach)
      .load()
      .filter((r) => (statusFilter ? r.status === statusFilter : true));

    const output =
      format === "json"
        ? JSON.stringify(records, null, 2) + "\n"
        : stringify(records.map(outreachToRow), { header: true, columns: [...OUTREACH_COLUMNS] });

    if (outFile) {
      writeFileSync(outFile, output, "utf8");
      logger.success(`Exported ${records.length} record(s) to ${outFile}`);
    } else {
      process.stdout.write(output);
    }
  },
} as const;
