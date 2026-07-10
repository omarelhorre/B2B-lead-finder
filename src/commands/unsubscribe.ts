import type { CommandContext } from "../index.js";
import { logger } from "../utils/logger.js";
import { normalizeEmail } from "../utils/validation.js";

export default {
  summary: "Add an address to the suppression list",
  async run(ctx: CommandContext): Promise<void> {
    const raw = ctx.args[0];
    if (!raw) {
      logger.error("Usage: b2b unsubscribe <email>");
      return;
    }
    const email = normalizeEmail(raw);
    if (!email) {
      logger.error(`Not a valid email: ${raw}`);
      return;
    }
    // SuppressionList.add() lands in Phase 3; wired here then.
    logger.info(`Would suppress: ${email} (SuppressionList lands in Phase 3).`);
  },
} as const;
