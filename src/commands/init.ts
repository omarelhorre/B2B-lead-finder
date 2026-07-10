import type { CommandContext } from "../index.js";
import { logger } from "../utils/logger.js";

export default {
  summary: "Interactive setup wizard (.env + data files)",
  async run(_ctx: CommandContext): Promise<void> {
    // Full @clack/prompts wizard lands in Phase 8.
    logger.info("`init` wizard is scaffolded — implementation lands in Phase 8.");
    logger.info("For now: copy .env.example to .env and fill in the values.");
  },
} as const;
