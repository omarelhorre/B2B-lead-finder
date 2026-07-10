import { describe, it, expect } from "vitest";
import { detectStop, normalizeMessageId, toReferenceList } from "../../../src/imap/parser.js";

describe("detectStop", () => {
  it("detects common opt-out phrasings (FR + EN)", () => {
    for (const s of ["STOP", "stop", "Merci de me désabonner", "unsubscribe please", "Ne plus me contacter svp", "Arrêtez de m'écrire", "please remove me", "opt-out"]) {
      expect(detectStop(s)).toBe(true);
    }
  });

  it("does not fire on a normal interested reply", () => {
    expect(detectStop("Bonjour, oui je suis intéressé, appelez-moi demain.")).toBe(false);
    expect(detectStop("")).toBe(false);
  });

  it("only inspects the head of long threads", () => {
    const longReply = "Bonjour, très intéressé !\n\n" + "x".repeat(500) + "\n> ... stop ...";
    expect(detectStop(longReply)).toBe(false);
  });
});

describe("normalizeMessageId", () => {
  it("strips angle brackets and whitespace", () => {
    expect(normalizeMessageId("  <abc@x.ma> ")).toBe("abc@x.ma");
    expect(normalizeMessageId("abc@x.ma")).toBe("abc@x.ma");
  });
});

describe("toReferenceList", () => {
  it("splits a string of ids and normalizes each", () => {
    expect(toReferenceList("<a@x> <b@y>")).toEqual(["a@x", "b@y"]);
  });
  it("accepts an array and undefined", () => {
    expect(toReferenceList(["<a@x>", "b@y"])).toEqual(["a@x", "b@y"]);
    expect(toReferenceList(undefined)).toEqual([]);
  });
});
