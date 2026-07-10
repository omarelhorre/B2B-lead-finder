import { describe, it, expect } from "vitest";
import { EmailGenerator, type EmailGeneratorConfig } from "../../../src/email/generator.js";
import { countWords, type AIProvider, type DraftedEmail } from "../../../src/ai/types.js";
import type { Lead } from "../../../src/leads/types.js";
import { sampleAnalysis } from "../../fixtures/ai.js";

const cfg: EmailGeneratorConfig = {
  sender: { name: "Omar El Horre", company: "Omar Dev", email: "contact@omar.ma", phone: "+212 6 00" },
  socialProof: "j'ai développé la plateforme AQLUMA",
  callWindow: "9h–midi",
  maxWords: 120,
};

const lead: Lead = { businessName: "Boulangerie Atlas", website: "https://atlas.ma", country: "MA", source: "csv" };

function providerReturning(draft: Partial<DraftedEmail>): AIProvider {
  const body = draft.body ?? "Bonjour, un court message.";
  return {
    name: "fake",
    analyzeSite: async () => sampleAnalysis,
    draftEmail: async () => ({ subject: draft.subject ?? "Objet", body, wordCount: draft.wordCount ?? countWords(body) }),
  };
}

function providerThatThrows(): AIProvider {
  return {
    name: "fake",
    analyzeSite: async () => sampleAnalysis,
    draftEmail: async () => {
      throw new Error("backend down");
    },
  };
}

describe("EmailGenerator", () => {
  it("uses the AI draft when it is valid and within the word cap", async () => {
    const gen = new EmailGenerator(providerReturning({ subject: "Une remarque", body: "Bonjour, message court et honnête." }), cfg);
    const result = await gen.generate({ lead, analysis: sampleAnalysis });
    expect(result.usedFallback).toBe(false);
    expect(result.subject).toBe("Une remarque");
    expect(result.body).toContain("message court");
  });

  it("ALWAYS appends the compliance footer with a STOP opt-out", async () => {
    const gen = new EmailGenerator(providerReturning({ body: "Bonjour." }), cfg);
    const result = await gen.generate({ lead, analysis: sampleAnalysis });
    expect(result.body).toMatch(/STOP/);
    expect(result.body).toContain("Omar Dev");
  });

  it("falls back to the template when the AI exceeds the word cap", async () => {
    const longBody = Array.from({ length: 130 }, () => "mot").join(" ");
    const gen = new EmailGenerator(providerReturning({ body: longBody, wordCount: 130 }), cfg);
    const result = await gen.generate({ lead, analysis: sampleAnalysis });
    expect(result.usedFallback).toBe(true);
    expect(result.wordCount).toBeLessThan(120);
    expect(result.body).toMatch(/STOP/);
    expect(result.body).toContain("Boulangerie Atlas");
  });

  it("falls back when the AI returns an empty body", async () => {
    const gen = new EmailGenerator(providerReturning({ body: "   " }), cfg);
    const result = await gen.generate({ lead, analysis: sampleAnalysis });
    expect(result.usedFallback).toBe(true);
  });

  it("falls back when the AI throws", async () => {
    const gen = new EmailGenerator(providerThatThrows(), cfg);
    const result = await gen.generate({ lead, analysis: sampleAnalysis });
    expect(result.usedFallback).toBe(true);
    expect(result.body).toMatch(/STOP/);
  });
});
