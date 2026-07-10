import { z } from "zod";

/** A business to potentially contact. `website` is kept raw; normalize at use. */
export interface Lead {
  businessName: string;
  website: string;
  country?: string;
  city?: string;
  niche?: string;
  /** Name of the LeadSource that produced this lead. */
  source: string;
}

/**
 * A source of leads. Implementations stream leads lazily so large inputs (or
 * future paginated APIs) don't need to be buffered in memory.
 */
export interface LeadSource {
  readonly name: string;
  discover(): AsyncIterable<Lead>;
}

/** Raw CSV row shape (snake_case headers), before normalization into a Lead. */
export const LeadRowSchema = z.object({
  business_name: z.string().trim().min(1, "business_name is required"),
  website: z.string().trim().min(1, "website is required"),
  country: z.string().trim().optional().default(""),
  city: z.string().trim().optional().default(""),
  niche: z.string().trim().optional().default(""),
});
export type LeadRow = z.infer<typeof LeadRowSchema>;

export class LeadSourceError extends Error {
  override name = "LeadSourceError";
  constructor(message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
  }
}
