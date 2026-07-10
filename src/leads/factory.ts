import { paths } from "../config/paths.js";
import { CsvLeadSource } from "./csv-source.js";
import { LeadSourceError, type LeadSource } from "./types.js";

export type LeadSourceKind = "csv";

export interface LeadSourceConfig {
  kind?: LeadSourceKind;
  /** Override the CSV path; defaults to data/leads.csv. */
  filePath?: string;
}

/**
 * Build a LeadSource. Only "csv" exists in v1; future sources (Places,
 * directory scrapers) plug in here without touching the pipeline.
 */
export function createLeadSource(config: LeadSourceConfig = {}): LeadSource {
  const kind = config.kind ?? "csv";
  switch (kind) {
    case "csv":
      return new CsvLeadSource({ filePath: config.filePath ?? paths.leads });
    default: {
      const never: never = kind;
      throw new LeadSourceError(`Unknown lead source: ${String(never)}`);
    }
  }
}
