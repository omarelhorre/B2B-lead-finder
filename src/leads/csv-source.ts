import { createReadStream, existsSync } from "node:fs";
import { parse } from "csv-parse";
import { logger } from "../utils/logger.js";
import { toUrl } from "../utils/validation.js";
import { LeadRowSchema, LeadSourceError, type Lead, type LeadSource } from "./types.js";

export interface CsvLeadSourceOptions {
  filePath: string;
  /** Emit a warning and skip invalid rows (default) instead of throwing. */
  skipInvalid?: boolean;
}

/**
 * Reads leads from a CSV with headers:
 *   business_name,website,country,city,niche
 * Streams rows lazily and skips (with a warning) rows missing required fields
 * or carrying an unparseable website.
 */
export class CsvLeadSource implements LeadSource {
  readonly name = "csv";
  private readonly filePath: string;
  private readonly skipInvalid: boolean;

  constructor(options: CsvLeadSourceOptions) {
    this.filePath = options.filePath;
    this.skipInvalid = options.skipInvalid ?? true;
  }

  async *discover(): AsyncIterable<Lead> {
    if (!existsSync(this.filePath)) {
      throw new LeadSourceError(
        `Leads file not found: ${this.filePath}. Copy data/leads.example.csv to data/leads.csv and add your leads.`,
      );
    }

    const parser = createReadStream(this.filePath).pipe(
      parse({ columns: true, trim: true, skip_empty_lines: true, bom: true, relax_column_count: true }),
    );

    let rowNum = 1; // header is row 1
    try {
      for await (const record of parser as AsyncIterable<Record<string, string>>) {
        rowNum++;
        const parsed = LeadRowSchema.safeParse(record);
        if (!parsed.success) {
          const msg = parsed.error.issues.map((i) => i.message).join("; ");
          if (!this.skipInvalid) throw new LeadSourceError(`Invalid lead at row ${rowNum}: ${msg}`);
          logger.warn(`Skipping lead at row ${rowNum}: ${msg}`);
          continue;
        }

        const row = parsed.data;
        if (!toUrl(row.website)) {
          if (!this.skipInvalid) throw new LeadSourceError(`Invalid website at row ${rowNum}: ${row.website}`);
          logger.warn(`Skipping lead at row ${rowNum}: unparseable website "${row.website}"`);
          continue;
        }

        yield {
          businessName: row.business_name,
          website: row.website,
          country: row.country || undefined,
          city: row.city || undefined,
          niche: row.niche || undefined,
          source: this.name,
        };
      }
    } catch (err) {
      if (err instanceof LeadSourceError) throw err;
      throw new LeadSourceError(`Failed reading leads file: ${this.filePath}`, err);
    }
  }
}
