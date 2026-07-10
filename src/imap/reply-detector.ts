import type { OutreachStore } from "../tracking/outreach-store.js";
import type { SuppressionList } from "../tracking/suppression.js";
import { logger } from "../utils/logger.js";
import { detectStop, normalizeMessageId, toReferenceList } from "./parser.js";

/** A message pulled from the inbox, reduced to what reply-matching needs. */
export interface IncomingMessage {
  inReplyTo?: string;
  references?: string[];
  from?: string;
  subject?: string;
  text?: string;
}

/** Source of recent inbox messages. The imapflow adapter is the default impl. */
export interface MailboxReader {
  fetchRecent(sinceDays: number): AsyncIterable<IncomingMessage>;
}

export interface ReplyDetectorDeps {
  reader: MailboxReader;
  store: OutreachStore;
  suppression: SuppressionList;
  /** Optional notification hook (e.g. Telegram). */
  notify?: (text: string) => Promise<unknown>;
}

export interface ReplySummary {
  scanned: number;
  matched: number;
  replies: number;
  stops: number;
}

/**
 * Matches inbox replies to prior outreach (by In-Reply-To / References) and
 * updates state: a normal reply -> status "replied"; a STOP reply -> auto
 * suppress + status "opted_out". Never contacts anyone; read + bookkeeping only.
 */
export class ReplyDetector {
  constructor(private readonly deps: ReplyDetectorDeps) {}

  async poll(sinceDays = 7): Promise<ReplySummary> {
    const summary: ReplySummary = { scanned: 0, matched: 0, replies: 0, stops: 0 };

    // Index outreach by normalized message-id.
    const byId = new Map<string, { id: string; email: string; business: string; terminal: boolean }>();
    for (const r of this.deps.store.load()) {
      if (r.messageId) {
        const terminal = r.status === "replied" || r.status === "opted_out";
        byId.set(normalizeMessageId(r.messageId), { id: r.id, email: r.email, business: r.businessName, terminal });
      }
    }

    const handled = new Set<string>(); // outreach record ids already processed this poll

    for await (const msg of this.deps.reader.fetchRecent(sinceDays)) {
      summary.scanned++;

      const candidateIds = [
        ...(msg.inReplyTo ? [normalizeMessageId(msg.inReplyTo)] : []),
        ...toReferenceList(msg.references),
      ];
      let rec: { id: string; email: string; business: string; terminal: boolean } | undefined;
      for (const id of candidateIds) {
        rec = byId.get(id);
        if (rec) break;
      }
      // Skip unmatched and already-handled (this poll or a previous run).
      if (!rec || rec.terminal || handled.has(rec.id)) continue;
      handled.add(rec.id);
      summary.matched++;

      const now = new Date().toISOString();
      if (detectStop(msg.text ?? "")) {
        this.deps.suppression.add(rec.email, "stop-reply");
        this.deps.store.update(rec.id, { status: "opted_out", repliedAt: now });
        summary.stops++;
        logger.info(`STOP reply from ${rec.email} — suppressed.`);
        await this.deps.notify?.(`🛑 STOP — ${rec.email} (${rec.business}) ajouté à la liste de suppression.`).catch(() => {});
      } else {
        this.deps.store.update(rec.id, { status: "replied", repliedAt: now });
        summary.replies++;
        logger.info(`Reply from ${rec.email} (${rec.business}).`);
        await this.deps.notify?.(`📩 Réponse — ${rec.business} <${rec.email}>`).catch(() => {});
      }
    }

    return summary;
  }
}

// ---------------------------------------------------------------------------
// imapflow adapter — the real MailboxReader
// ---------------------------------------------------------------------------

export interface ImapConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  mailbox?: string;
}

/**
 * Connects to an IMAP server, reads recent INBOX messages, and yields them as
 * IncomingMessage. Body/headers are parsed with mailparser for robustness.
 */
export class ImapflowReader implements MailboxReader {
  constructor(private readonly cfg: ImapConfig) {}

  async *fetchRecent(sinceDays: number): AsyncIterable<IncomingMessage> {
    const { ImapFlow } = await import("imapflow");
    const { simpleParser } = await import("mailparser");

    const client = new ImapFlow({
      host: this.cfg.host,
      port: this.cfg.port,
      secure: this.cfg.secure,
      auth: { user: this.cfg.user, pass: this.cfg.pass },
      logger: false,
    });

    await client.connect();
    const lock = await client.getMailboxLock(this.cfg.mailbox ?? "INBOX");
    try {
      const since = new Date(Date.now() - sinceDays * 86_400_000);
      for await (const message of client.fetch({ since }, { source: true, uid: true })) {
        const source = (message as { source?: Buffer }).source;
        if (!source) continue;
        const parsed = await simpleParser(source);
        const from = parsed.from?.value?.[0]?.address;
        yield {
          inReplyTo: parsed.inReplyTo,
          references: toReferenceList(parsed.references),
          from,
          subject: parsed.subject,
          text: parsed.text ?? "",
        };
      }
    } finally {
      lock.release();
      await client.logout().catch(() => {});
    }
  }
}
