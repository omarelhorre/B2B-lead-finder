import { readCsvRows, writeCsvAtomic } from "../utils/csv.js";
import {
  isOutreachStatus,
  OUTREACH_COLUMNS,
  TrackingError,
  type OutreachRecord,
  type OutreachStatus,
} from "./types.js";

function rowToRecord(row: Record<string, string>): OutreachRecord {
  const status = row.status ?? "";
  return {
    id: row.id ?? "",
    businessName: row.business_name ?? "",
    website: row.website ?? "",
    email: row.email ?? "",
    domain: row.domain ?? "",
    country: row.country ?? "",
    status: isOutreachStatus(status) ? status : "sent",
    observation: row.observation ?? "",
    messageId: row.message_id ?? "",
    subject: row.subject ?? "",
    sentAt: row.sent_at ?? "",
    repliedAt: row.replied_at ?? "",
    updatedAt: row.updated_at ?? "",
    error: row.error ?? "",
  };
}

export function outreachToRow(r: OutreachRecord): Record<string, string> {
  return {
    id: r.id,
    business_name: r.businessName,
    website: r.website,
    email: r.email,
    domain: r.domain,
    country: r.country,
    status: r.status,
    observation: r.observation,
    message_id: r.messageId,
    subject: r.subject,
    sent_at: r.sentAt,
    replied_at: r.repliedAt,
    updated_at: r.updatedAt,
    error: r.error,
  };
}

export type NewOutreach = Omit<OutreachRecord, "id" | "updatedAt">;

/**
 * Read/write store for data/outreach.csv. Small dataset, so mutations use
 * load-modify-write with an atomic file swap (no partial writes).
 */
export class OutreachStore {
  constructor(private readonly filePath: string) {}

  load(): OutreachRecord[] {
    return readCsvRows(this.filePath).map(rowToRecord);
  }

  private writeAll(records: OutreachRecord[]): void {
    writeCsvAtomic(this.filePath, OUTREACH_COLUMNS, records.map(outreachToRow));
  }

  /** Append a new record, assigning a monotonic id and updatedAt. Returns it. */
  append(entry: NewOutreach): OutreachRecord {
    const records = this.load();
    const now = new Date().toISOString();
    const nextId = String(records.reduce((max, r) => Math.max(max, Number(r.id) || 0), 0) + 1);
    const record: OutreachRecord = { ...entry, id: nextId, updatedAt: now };
    records.push(record);
    this.writeAll(records);
    return record;
  }

  /** Patch an existing record by id (also bumps updatedAt). Throws if absent. */
  update(id: string, patch: Partial<Omit<OutreachRecord, "id">>): OutreachRecord {
    const records = this.load();
    const idx = records.findIndex((r) => r.id === id);
    if (idx === -1) throw new TrackingError(`No outreach record with id ${id}`);
    const updated: OutreachRecord = { ...records[idx]!, ...patch, id, updatedAt: new Date().toISOString() };
    records[idx] = updated;
    this.writeAll(records);
    return updated;
  }

  /** First record matching a message-id (used by IMAP reply detection, Phase 7). */
  findByMessageId(messageId: string): OutreachRecord | undefined {
    if (!messageId) return undefined;
    return this.load().find((r) => r.messageId === messageId);
  }

  /** Aggregate counts by status. */
  countByStatus(): Record<OutreachStatus, number> {
    const counts = { sent: 0, replied: 0, bounced: 0, failed: 0, opted_out: 0 };
    for (const r of this.load()) counts[r.status]++;
    return counts;
  }
}
