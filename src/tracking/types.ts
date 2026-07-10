export const OUTREACH_STATUSES = ["sent", "replied", "bounced", "failed", "opted_out"] as const;
export type OutreachStatus = (typeof OUTREACH_STATUSES)[number];

export function isOutreachStatus(v: string): v is OutreachStatus {
  return (OUTREACH_STATUSES as readonly string[]).includes(v);
}

/** One outreach attempt. camelCase in code; snake_case on disk (see columns). */
export interface OutreachRecord {
  id: string;
  businessName: string;
  website: string;
  email: string;
  domain: string;
  country: string;
  status: OutreachStatus;
  observation: string;
  messageId: string;
  subject: string;
  sentAt: string; // ISO 8601
  repliedAt: string; // ISO 8601 or ""
  updatedAt: string; // ISO 8601
  error: string;
}

/** Column order on disk — keep in sync with data/outreach.example.csv. */
export const OUTREACH_COLUMNS = [
  "id",
  "business_name",
  "website",
  "email",
  "domain",
  "country",
  "status",
  "observation",
  "message_id",
  "subject",
  "sent_at",
  "replied_at",
  "updated_at",
  "error",
] as const;

export interface SuppressionEntry {
  email: string;
  reason: string;
  addedAt: string; // ISO 8601
}

export const SUPPRESSION_COLUMNS = ["email", "reason", "added_at"] as const;

export class TrackingError extends Error {
  override name = "TrackingError";
  constructor(message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
  }
}
