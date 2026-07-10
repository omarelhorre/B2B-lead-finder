import { logger } from "../utils/logger.js";
import type { Notifier, PipelineEvent } from "../pipeline/pipeline.js";
import type { MessageSink, TelegramConfig } from "./types.js";

export interface TelegramOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Sends notifications via the Telegram Bot API (raw HTTP, no SDK).
 * Implements both the pipeline Notifier (sent/failed events) and a generic
 * MessageSink (used by reply detection). Failures are swallowed and logged —
 * a notification problem must never break outreach.
 */
export class TelegramNotifier implements Notifier, MessageSink {
  private readonly cfg: TelegramConfig;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(cfg: TelegramConfig, options: TelegramOptions = {}) {
    this.cfg = cfg;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  /** True when both a bot token and chat id are configured. */
  enabled(): boolean {
    return Boolean(this.cfg.botToken && this.cfg.chatId);
  }

  async notify(event: PipelineEvent): Promise<void> {
    if (!this.enabled()) return;
    await this.send(this.format(event));
  }

  async send(text: string): Promise<boolean> {
    if (!this.enabled()) return false;
    const url = `https://api.telegram.org/bot${this.cfg.botToken}/sendMessage`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: this.cfg.chatId, text, disable_web_page_preview: true }),
        signal: controller.signal,
      });
      if (!res.ok) {
        logger.debug(`Telegram sendMessage HTTP ${res.status}`);
        return false;
      }
      return true;
    } catch (err) {
      logger.debug("Telegram sendMessage failed", err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private format(event: PipelineEvent): string {
    if (event.type === "sent") {
      return [
        `✅ Envoyé — ${event.lead.businessName}`,
        `À : ${event.email}`,
        `Objet : ${event.subject}`,
        `Observation : ${event.observation}`,
      ].join("\n");
    }
    return [`❌ Échec d'envoi — ${event.lead.businessName}`, `À : ${event.email}`, `Erreur : ${event.error ?? "inconnue"}`].join("\n");
  }
}
