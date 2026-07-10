import { normalizeEmail } from "../utils/validation.js";
import { readCsvRows, writeCsvAtomic } from "../utils/csv.js";
import { SUPPRESSION_COLUMNS, type SuppressionEntry } from "./types.js";

/**
 * The do-not-contact list (data/suppression.csv): hard bounces, STOP replies,
 * and manual additions. Checked before every send. Emails are normalized
 * (lowercased/trimmed) on both read and write so matching is exact.
 */
export class SuppressionList {
  private cache: Map<string, SuppressionEntry> | undefined;

  constructor(private readonly filePath: string) {}

  private ensureLoaded(): Map<string, SuppressionEntry> {
    if (this.cache) return this.cache;
    const map = new Map<string, SuppressionEntry>();
    for (const row of readCsvRows(this.filePath)) {
      const email = normalizeEmail(row.email ?? "");
      if (!email) continue;
      if (!map.has(email)) {
        map.set(email, { email, reason: row.reason ?? "", addedAt: row.added_at ?? "" });
      }
    }
    this.cache = map;
    return map;
  }

  /** Set of suppressed emails (normalized) — handy for the compliance gate. */
  emails(): Set<string> {
    return new Set(this.ensureLoaded().keys());
  }

  has(email: string): boolean {
    const normalized = normalizeEmail(email);
    if (!normalized) return false;
    return this.ensureLoaded().has(normalized);
  }

  entries(): SuppressionEntry[] {
    return [...this.ensureLoaded().values()];
  }

  /**
   * Add an email. No-op if already suppressed or unparseable.
   * Returns true if a new entry was written.
   */
  add(email: string, reason: string): boolean {
    const normalized = normalizeEmail(email);
    if (!normalized) return false;
    const map = this.ensureLoaded();
    if (map.has(normalized)) return false;

    map.set(normalized, { email: normalized, reason, addedAt: new Date().toISOString() });
    this.flush(map);
    return true;
  }

  private flush(map: Map<string, SuppressionEntry>): void {
    const rows = [...map.values()].map((e) => ({ email: e.email, reason: e.reason, added_at: e.addedAt }));
    writeCsvAtomic(this.filePath, SUPPRESSION_COLUMNS, rows);
  }
}
