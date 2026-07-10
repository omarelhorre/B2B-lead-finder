import { describe, it, expect } from "vitest";
import { isCountryAllowed } from "../../../src/compliance/country.js";

describe("isCountryAllowed", () => {
  const allowed = ["MA"];

  it("allows a matching country, case-insensitively", () => {
    expect(isCountryAllowed("MA", allowed)).toBe(true);
    expect(isCountryAllowed("ma", allowed)).toBe(true);
    expect(isCountryAllowed("  MA ", allowed)).toBe(true);
  });

  it("blocks a non-listed country", () => {
    expect(isCountryAllowed("FR", allowed)).toBe(false);
  });

  it("blocks unknown/blank country when a list is set (conservative)", () => {
    expect(isCountryAllowed(undefined, allowed)).toBe(false);
    expect(isCountryAllowed("", allowed)).toBe(false);
    expect(isCountryAllowed("   ", allowed)).toBe(false);
  });

  it("allows everything when the list is empty", () => {
    expect(isCountryAllowed("FR", [])).toBe(true);
    expect(isCountryAllowed(undefined, [])).toBe(true);
  });
});
