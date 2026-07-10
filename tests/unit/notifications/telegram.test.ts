import { describe, it, expect } from "vitest";
import { TelegramNotifier } from "../../../src/notifications/telegram.js";
import type { PipelineEvent } from "../../../src/pipeline/pipeline.js";
import type { Lead } from "../../../src/leads/types.js";

const lead: Lead = { businessName: "Atlas", website: "https://atlas.ma", country: "MA", source: "csv" };

function capturingFetch() {
  const calls: { url: string; body: unknown }[] = [];
  const fetchImpl = (async (url: RequestInfo | URL, opts?: RequestInit) => {
    calls.push({ url: url.toString(), body: JSON.parse(String(opts?.body ?? "{}")) });
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  return { calls, fetchImpl };
}

describe("TelegramNotifier", () => {
  it("is disabled and sends nothing without token/chat id", async () => {
    const { calls, fetchImpl } = capturingFetch();
    const t = new TelegramNotifier({ botToken: "", chatId: "" }, { fetchImpl });
    expect(t.enabled()).toBe(false);
    expect(await t.send("hi")).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("posts to the Bot API with chat id and text", async () => {
    const { calls, fetchImpl } = capturingFetch();
    const t = new TelegramNotifier({ botToken: "TOK", chatId: "42" }, { fetchImpl });
    expect(await t.send("bonjour")).toBe(true);
    expect(calls[0]!.url).toBe("https://api.telegram.org/botTOK/sendMessage");
    expect(calls[0]!.body).toMatchObject({ chat_id: "42", text: "bonjour" });
  });

  it("formats a sent event with business, email, subject, observation", async () => {
    const { calls, fetchImpl } = capturingFetch();
    const t = new TelegramNotifier({ botToken: "TOK", chatId: "42" }, { fetchImpl });
    const event: PipelineEvent = { type: "sent", lead, email: "c@atlas.ma", subject: "Une remarque", observation: "Pas de HTTPS", messageId: "<m@x>" };
    await t.notify(event);
    const text = (calls[0]!.body as { text: string }).text;
    expect(text).toContain("Atlas");
    expect(text).toContain("c@atlas.ma");
    expect(text).toContain("Une remarque");
    expect(text).toContain("Pas de HTTPS");
  });

  it("swallows network errors and returns false", async () => {
    const fetchImpl = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    const t = new TelegramNotifier({ botToken: "TOK", chatId: "42" }, { fetchImpl });
    expect(await t.send("x")).toBe(false);
  });
});
