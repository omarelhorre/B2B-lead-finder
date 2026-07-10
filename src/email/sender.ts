import { randomUUID } from "node:crypto";
import { emailDomain } from "../utils/validation.js";
import { logger } from "../utils/logger.js";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
}

export interface EmailSenderConfig {
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  smtp: SmtpConfig;
  /** Mailbox for List-Unsubscribe + human STOP path. Defaults to fromEmail. */
  unsubscribeMailto?: string;
  dryRun?: boolean;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  /** Plain-text body (already includes the compliance footer). */
  text: string;
}

export interface SendResult {
  messageId: string;
  accepted: boolean;
  dryRun: boolean;
}

/** Minimal transport surface we use — lets tests inject a fake for nodemailer. */
export interface MailTransport {
  sendMail(options: {
    from: { name: string; address: string };
    to: string;
    replyTo?: string;
    subject: string;
    text: string;
    messageId: string;
    headers: Record<string, string>;
  }): Promise<{ messageId?: string; accepted?: unknown[]; rejected?: unknown[] }>;
  verify?(): Promise<boolean>;
}

/**
 * Sends plain-text French outreach via a self-hosted SMTP (Postfix).
 * Deliverability by legitimacy, not tricks: real From/Reply-To, a working
 * List-Unsubscribe header, no HTML, and no open-tracking pixel.
 */
export class EmailSender {
  private readonly cfg: EmailSenderConfig;
  private transport: MailTransport | undefined;
  private readonly injected: boolean;

  constructor(cfg: EmailSenderConfig, deps?: { transport?: MailTransport }) {
    this.cfg = cfg;
    this.transport = deps?.transport;
    this.injected = deps?.transport !== undefined;
  }

  /** Verify SMTP connectivity/auth (no-op in dry-run). */
  async verify(): Promise<boolean> {
    if (this.cfg.dryRun) return true;
    const t = await this.getTransport();
    if (!t.verify) return true;
    try {
      return await t.verify();
    } catch (err) {
      logger.warn("SMTP verify failed", err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  async send(email: OutgoingEmail): Promise<SendResult> {
    const messageId = this.newMessageId();
    const headers = this.headers();

    if (this.cfg.dryRun) {
      logger.info(`[dry-run] would send to ${email.to}: "${email.subject}" (id ${messageId})`);
      return { messageId, accepted: true, dryRun: true };
    }

    const t = await this.getTransport();
    const info = await t.sendMail({
      from: { name: this.cfg.fromName, address: this.cfg.fromEmail },
      to: email.to,
      replyTo: this.cfg.replyTo ?? this.cfg.fromEmail,
      subject: email.subject,
      text: email.text,
      messageId,
      headers,
    });

    const accepted = (info.accepted?.length ?? 0) > 0 && (info.rejected?.length ?? 0) === 0;
    return { messageId: info.messageId || messageId, accepted, dryRun: false };
  }

  private headers(): Record<string, string> {
    const unsub = this.cfg.unsubscribeMailto ?? this.cfg.fromEmail;
    return {
      "List-Unsubscribe": `<mailto:${unsub}?subject=unsubscribe>`,
      // Identifies bulk/auto mail honestly; helps some providers classify correctly.
      "Auto-Submitted": "auto-generated",
    };
  }

  private newMessageId(): string {
    const domain = emailDomain(this.cfg.fromEmail) ?? "localhost";
    return `<${randomUUID()}@${domain}>`;
  }

  private async getTransport(): Promise<MailTransport> {
    if (this.transport) return this.transport;
    if (this.injected) throw new Error("Injected transport is missing");
    const nodemailer = (await import("nodemailer")).default;
    this.transport = nodemailer.createTransport({
      host: this.cfg.smtp.host,
      port: this.cfg.smtp.port,
      secure: this.cfg.smtp.secure,
      auth: this.cfg.smtp.user ? { user: this.cfg.smtp.user, pass: this.cfg.smtp.pass } : undefined,
    }) as unknown as MailTransport;
    return this.transport;
  }
}
