import type { CommandContext } from "../index.js";
import { logger } from "../utils/logger.js";

export default {
  summary: "Show outreach stats from data/outreach.csv",
  async run(_ctx: CommandContext): Promise<void> {
    // Reads/aggregates data/outreach.csv once OutreachStore lands (Phase 3).
    logger.info("`status` is scaffolded — stats display lands in Phase 8 (store in Phase 3).");
  },
} as const;
