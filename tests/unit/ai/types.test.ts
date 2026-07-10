import { describe, it, expect } from "vitest";
import {
  AIError,
  assertGrounded,
  countWords,
  DraftedEmailSchema,
  extractJsonObject,
  parseJsonResponse,
  SiteAnalysisSchema,
} from "../../../src/ai/types.js";
import { sampleAnalysis, sampleSiteContext } from "../../fixtures/ai.js";

describe("extractJsonObject", () => {
  it("returns null when no object is present", () => {
    expect(extractJsonObject("just prose")).toBeNull();
  });

  it("extracts a bare object", () => {
    expect(extractJsonObject('{"a":1}')).toBe('{"a":1}');
  });

  it("extracts from surrounding prose and code fences", () => {
    const wrapped = "Voici le JSON :\n```json\n{\"a\": 1, \"b\": {\"c\": 2}}\n```\nMerci !";
    expect(extractJsonObject(wrapped)).toBe('{"a": 1, "b": {"c": 2}}');
  });

  it("ignores braces inside strings", () => {
    const s = '{"msg": "a } brace { inside"}';
    expect(extractJsonObject(`noise ${s} tail`)).toBe(s);
  });

  it("handles escaped quotes inside strings", () => {
    const s = '{"q": "he said \\"hi\\" }"}';
    expect(extractJsonObject(s)).toBe(s);
  });
});

describe("parseJsonResponse", () => {
  it("validates against the schema", () => {
    const parsed = parseJsonResponse(SiteAnalysisSchema, JSON.stringify(sampleAnalysis), "test");
    expect(parsed).toEqual(sampleAnalysis);
  });

  it("throws AIError when no JSON is found", () => {
    expect(() => parseJsonResponse(SiteAnalysisSchema, "nope", "test")).toThrow(AIError);
  });

  it("throws AIError on schema mismatch", () => {
    const bad = JSON.stringify({ observation: "x" }); // missing required fields
    expect(() => parseJsonResponse(SiteAnalysisSchema, bad, "test")).toThrow(/did not match schema/);
  });

  it("throws AIError on invalid JSON", () => {
    expect(() => parseJsonResponse(DraftedEmailSchema, "{not json", "test")).toThrow(AIError);
  });
});

describe("assertGrounded", () => {
  it("passes when all referenced kinds exist", () => {
    expect(() => assertGrounded(sampleAnalysis, sampleSiteContext.findings)).not.toThrow();
  });

  it("throws when a referenced kind was fabricated", () => {
    const fabricated = { ...sampleAnalysis, basedOnFindingKinds: ["no-https", "invented-problem"] };
    expect(() => assertGrounded(fabricated, sampleSiteContext.findings)).toThrow(/fabricated|not present/i);
  });
});

describe("countWords", () => {
  it("counts whitespace-delimited words", () => {
    expect(countWords("bonjour le monde")).toBe(3);
  });
  it("treats newlines and multiple spaces as separators", () => {
    expect(countWords("un\ndeux   trois\n\nquatre")).toBe(4);
  });
  it("returns 0 for empty/whitespace", () => {
    expect(countWords("   \n ")).toBe(0);
  });
});
