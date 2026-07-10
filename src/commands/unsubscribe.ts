import type { CommandContext } from "../index.js";
import { logger } from "../utils/logger.js";
import { normalizeEmail } from "../utils/validation.js";
import { paths } from "../config/paths.js";
import { SuppressionList } from "../tracking/suppression.js";

export default {
  summary: "Add an address to the suppression list",
  async run(ctx: CommandContext): Promise<void> {
    const raw = ctx.args[0];
    if (!raw) {
      logger.error("Usage: b2b unsubscribe <email> [--reason <text>]");
      return;
    }
    const email = normalizeEmail(raw);
    if (!email) {
      logger.error(`Not a valid email: ${raw}`);
      return;
    }

    const reason = typeof ctx.flags["reason"] === "string" ? ctx.flags["reason"] : "manual";
    const list = new SuppressionList(paths.suppression);
    const added = list.add(email, reason);

    if (added) logger.success(`Suppressed ${email} (reason: ${reason}).`);
    else logger.info(`${email} was already on the suppression list — no change.`);
  },
} as const;
