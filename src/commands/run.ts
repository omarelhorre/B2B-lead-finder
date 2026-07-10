import type { CommandContext } from "../index.js";
import { loadConfig } from "../config/loader.js";
import { createProvider } from "../ai/provider.js";
import { logger } from "../utils/logger.js";

export default {
  summary: "Run the outreach pipeline",
  async run(ctx: CommandContext): Promise<void> {
    const { env } = loadConfig();
    const dryRun = ctx.flags["dry-run"] === true;

    // AI provider is selected + validated here (Phase 1). The pipeline that
    // calls analyzeSite/draftEmail is wired across Phases 2–7.
    const provider = createProvider(env);

    logger.info(`Pipeline scaffolded. AI provider=${provider.name}, dryRun=${dryRun}.`);
    logger.info("Stages (Phases 2–7): discover → extract → gate → analyze → draft → send → track → notify → reply-poll.");
    if (dryRun) logger.info("--dry-run: no emails will be sent and no history written.");
  },
} as const;
