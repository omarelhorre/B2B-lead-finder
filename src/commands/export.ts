import type { CommandContext } from "../index.js";
import { logger } from "../utils/logger.js";

export default {
  summary: "Export filtered outreach data",
  async run(_ctx: CommandContext): Promise<void> {
    // Filtered CSV/stdout export lands in Phase 8 (store in Phase 3).
    logger.info("`export` is scaffolded — filtered export lands in Phase 8.");
  },
} as const;
