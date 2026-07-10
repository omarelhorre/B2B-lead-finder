import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SuppressionList } from "../../../src/tracking/suppression.js";

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "b2b-suppress-"));
  file = join(dir, "suppression.csv");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("SuppressionList", () => {
  it("reports false for an empty/missing list", () => {
    expect(new SuppressionList(file).has("x@a.ma")).toBe(false);
  });

  it("adds and matches emails case-insensitively", () => {
    const list = new SuppressionList(file);
    expect(list.add("Stop@Shop.MA", "stop-reply")).toBe(true);
    expect(list.has("stop@shop.ma")).toBe(true);
    expect(list.has("  STOP@SHOP.MA ")).toBe(true);
  });

  it("does not add duplicates", () => {
    const list = new SuppressionList(file);
    expect(list.add("a@b.ma", "manual")).toBe(true);
    expect(list.add("A@B.ma", "manual")).toBe(false);
    expect(list.entries()).toHaveLength(1);
  });

  it("ignores unparseable emails", () => {
    expect(new SuppressionList(file).add("not-an-email", "manual")).toBe(false);
  });

  it("persists across instances (reads back from disk)", () => {
    new SuppressionList(file).add("keep@me.ma", "hard-bounce");
    const fresh = new SuppressionList(file);
    expect(fresh.has("keep@me.ma")).toBe(true);
    expect(fresh.entries()[0]).toMatchObject({ email: "keep@me.ma", reason: "hard-bounce" });
  });
});
