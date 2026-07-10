import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OutreachStore, type NewOutreach } from "../../../src/tracking/outreach-store.js";
import { TrackingError } from "../../../src/tracking/types.js";

let dir: string;
let store: OutreachStore;

function newEntry(over: Partial<NewOutreach> = {}): NewOutreach {
  return {
    businessName: "Boulangerie Atlas",
    website: "https://boulangerie-atlas.ma",
    email: "contact@boulangerie-atlas.ma",
    domain: "boulangerie-atlas.ma",
    country: "MA",
    status: "sent",
    observation: "Pas de HTTPS",
    messageId: "<abc@mail>",
    subject: "Une remarque",
    sentAt: "2026-07-08T09:12:00.000Z",
    repliedAt: "",
    error: "",
    ...over,
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "b2b-outreach-"));
  store = new OutreachStore(join(dir, "outreach.csv"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("OutreachStore", () => {
  it("returns [] when the file does not exist", () => {
    expect(store.load()).toEqual([]);
  });

  it("appends with monotonic ids and round-trips through the file", () => {
    const a = store.append(newEntry());
    const b = store.append(newEntry({ email: "info@x.ma", domain: "x.ma", messageId: "<def@mail>" }));
    expect(a.id).toBe("1");
    expect(b.id).toBe("2");

    const reloaded = new OutreachStore(join(dir, "outreach.csv")).load();
    expect(reloaded).toHaveLength(2);
    expect(reloaded[0]).toMatchObject({ id: "1", email: "contact@boulangerie-atlas.ma", status: "sent" });
    expect(reloaded[0]!.updatedAt).not.toBe("");
  });

  it("updates a record by id and bumps updatedAt", () => {
    const a = store.append(newEntry());
    const updated = store.update(a.id, { status: "replied", repliedAt: "2026-07-09T14:00:00.000Z" });
    expect(updated.status).toBe("replied");
    expect(updated.repliedAt).toBe("2026-07-09T14:00:00.000Z");
    expect(store.load()[0]!.status).toBe("replied");
  });

  it("throws when updating a missing id", () => {
    expect(() => store.update("999", { status: "bounced" })).toThrow(TrackingError);
  });

  it("finds by message-id and aggregates counts by status", () => {
    store.append(newEntry({ messageId: "<m1@mail>" }));
    store.append(newEntry({ email: "b@x.ma", domain: "x.ma", messageId: "<m2@mail>", status: "replied" }));
    expect(store.findByMessageId("<m2@mail>")?.email).toBe("b@x.ma");
    expect(store.findByMessageId("<nope@mail>")).toBeUndefined();
    expect(store.countByStatus()).toMatchObject({ sent: 1, replied: 1, bounced: 0 });
  });
});
