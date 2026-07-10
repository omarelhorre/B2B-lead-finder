import { countWords, type AIProvider, type EmailContext, type Sender, type SiteAnalysis } from "../ai/types.js";
import type { Lead } from "../leads/types.js";
import { logger } from "../utils/logger.js";
import { renderBody, renderSubject, withFooter, type TemplateVars } from "./template.js";

export interface EmailGeneratorConfig {
  sender: Sender;
  /** Real, citable prior work (AQLUMA + freelance web dev). */
  socialProof: string;
  callWindow: string;
  maxWords: number;
}

export interface GeneratedEmail {
  subject: string;
  /** Final plain-text body, including the mandatory compliance footer. */
  body: string;
  /** Word count of the message content (excludes the appended footer). */
  wordCount: number;
  /** True when the deterministic template was used instead of the AI draft. */
  usedFallback: boolean;
  observation: string;
}

/**
 * Produces the final French email for a lead: asks the AI to draft it, enforces
 * the word cap, then ALWAYS appends the code-owned compliance footer. If the AI
 * fails, returns empty, or exceeds the word cap, it falls back to a deterministic
 * template so we always send a compliant, honest message.
 */
export class EmailGenerator {
  constructor(
    private readonly provider: AIProvider,
    private readonly cfg: EmailGeneratorConfig,
  ) {}

  async generate(input: { lead: Lead; analysis: SiteAnalysis }): Promise<GeneratedEmail> {
    const vars: TemplateVars = {
      businessName: input.lead.businessName,
      observation: input.analysis.observation,
      sender: this.cfg.sender,
      socialProof: this.cfg.socialProof,
      callWindow: this.cfg.callWindow,
    };

    const draft = await this.tryAiDraft(input);

    if (draft) {
      return {
        subject: draft.subject,
        body: withFooter(draft.body, this.cfg.sender),
        wordCount: draft.wordCount,
        usedFallback: false,
        observation: input.analysis.observation,
      };
    }

    // Deterministic fallback — guaranteed short, honest, compliant.
    const body = renderBody(vars);
    return {
      subject: renderSubject(vars),
      body: withFooter(body, this.cfg.sender),
      wordCount: countWords(body),
      usedFallback: true,
      observation: input.analysis.observation,
    };
  }

  /** Returns a valid AI draft, or null to signal "use the fallback". */
  private async tryAiDraft(input: { lead: Lead; analysis: SiteAnalysis }): Promise<{ subject: string; body: string; wordCount: number } | null> {
    const context: EmailContext = {
      business: {
        name: input.lead.businessName,
        website: input.lead.website,
        country: input.lead.country ?? "",
        city: input.lead.city,
        niche: input.lead.niche,
      },
      analysis: input.analysis,
      sender: this.cfg.sender,
      socialProof: this.cfg.socialProof,
      callWindow: this.cfg.callWindow,
      maxWords: this.cfg.maxWords,
    };

    try {
      const draft = await this.provider.draftEmail(context);
      if (!draft.subject.trim() || !draft.body.trim()) {
        logger.warn("AI returned an empty subject/body; falling back to template.");
        return null;
      }
      if (draft.wordCount > this.cfg.maxWords) {
        logger.warn(`AI draft was ${draft.wordCount} words (> ${this.cfg.maxWords}); falling back to template.`);
        return null;
      }
      return draft;
    } catch (err) {
      logger.warn("AI draftEmail failed; falling back to template.", err instanceof Error ? err.message : String(err));
      return null;
    }
  }
}
