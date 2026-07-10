import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ReplyDetector, type IncomingMessage, type MailboxReader } from "../../../src/imap/reply-detector.js";
import { OutreachStore, type NewOutreach } from "../../../src/tracking/outreach-store.js";
import { SuppressionList } from "../../../src/tracking/suppression.js";

let dir: string;
let store: OutreachStore;
let suppression: SuppressionList;

function fakeReader(messages: IncomingMessage[]): MailboxReader {
  return {
    async *fetchRecent() {
      yield* messages;
    },
  };
}

function entry(over: Partial<NewOutreach>): NewOutreach {
  return {
    businessName: "Atlas",
    website: "https://atlas.ma",
    email: "client@shop.ma",
    domain: "shop.ma",
    country: "MA",
    status: "sent",
    observation: "Pas de HTTPS",
    messageId: "<m1@omar.ma>",
    subject: "Une remarque",
    sentAt: "2026-07-09T09:00:00.000Z",
    repliedAt: "",
    error: "",
    ...over,
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "b2b-imap-"));
  store = new OutreachStore(join(dir, "outreach.csv"));
  suppression = new SuppressionList(join(dir, "suppression.csv"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("ReplyDetector", () => {
  it("marks a matched normal reply as replied and notifies", async () => {
    store.append(entry({}));
    const notes: string[] = [];
    const detector = new ReplyDetector({
      reader: fakeReader([{ inReplyTo: "<m1@omar.ma>", text: "Bonjour, oui intéressé !", from: "client@shop.ma" }]),
      store,
      suppression,
      notify: async (t) => void notes.push(t),
    });

    const summary = await detector.poll();
    expect(summary).toMatchObject({ matched: 1, replies: 1, stops: 0 });
    expect(store.load()[0]!.status).toBe("replied");
    expect(notes[0]).toContain("📩");
  });

  it("auto-suppresses a STOP reply and marks it opted_out", async () => {
    store.append(entry({}));
    const detector = new ReplyDetector({
      reader: fakeReader([{ inReplyTo: "<m1@omar.ma>", text: "STOP", from: "client@shop.ma" }]),
      store,
      suppression,
    });

    const summary = await detector.poll();
    expect(summary).toMatchObject({ matched: 1, replies: 0, stops: 1 });
    expect(store.load()[0]!.status).toBe("opted_out");
    expect(suppression.has("client@shop.ma")).toBe(true);
  });

  it("ignores messages that match no outreach", async () => {
    store.append(entry({}));
    const detector = new ReplyDetector({
      reader: fakeReader([{ inReplyTo: "<unknown@x>", text: "hello" }]),
      store,
      suppression,
    });
    const summary = await detector.poll();
    expect(summary).toMatchObject({ scanned: 1, matched: 0 });
    expect(store.load()[0]!.status).toBe("sent");
  });

  it("matches via the References header when In-Reply-To is absent", async () => {
    store.append(entry({}));
    const detector = new ReplyDetector({
      reader: fakeReader([{ references: ["<other@x>", "<m1@omar.ma>"], text: "merci" }]),
      store,
      suppression,
    });
    const summary = await detector.poll();
    expect(summary.matched).toBe(1);
  });

  it("does not re-handle a reply already in a terminal state", async () => {
    const rec = store.append(entry({}));
    store.update(rec.id, { status: "replied" });
    const detector = new ReplyDetector({
      reader: fakeReader([{ inReplyTo: "<m1@omar.ma>", text: "encore un message" }]),
      store,
      suppression,
    });
    const summary = await detector.poll();
    expect(summary.matched).toBe(0);
  });
});
