import { describe, it, expect } from "vitest";
import { buildAnalysisPrompt, buildEmailPrompt } from "../../../src/ai/prompts.js";
import { sampleEmailContext, sampleSiteContext } from "../../fixtures/ai.js";

describe("buildAnalysisPrompt", () => {
  const prompt = buildAnalysisPrompt(sampleSiteContext);

  it("instructs JSON-only output and forbids invention", () => {
    expect(prompt.system).toMatch(/UNIQUEMENT.*JSON/s);
    expect(prompt.system).toMatch(/inventer/i);
  });

  it("includes the verified findings in the user payload", () => {
    expect(prompt.user).toContain("no-https");
    expect(prompt.user).toContain("missing-viewport");
  });
});

describe("buildEmailPrompt", () => {
  const prompt = buildEmailPrompt(sampleEmailContext);

  it("enforces the word limit and single real social proof", () => {
    expect(prompt.user).toContain("120");
    expect(prompt.system).toMatch(/UNE SEULE preuve sociale/);
    expect(prompt.user).toContain("AQLUMA");
  });

  it("forbids adding an unsubscribe footer (compliance is code-owned)", () => {
    expect(prompt.system).toMatch(/désinscription/i);
  });

  it("passes the call window through", () => {
    expect(prompt.user).toContain("9h–midi");
  });
});
