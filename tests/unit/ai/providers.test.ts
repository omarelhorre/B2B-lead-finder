import { describe, it, expect } from "vitest";
import { createOpenAIProvider, type OpenAIChatClient } from "../../../src/ai/openai.js";
import { createClaudeCodeProvider, type ClaudeRunner } from "../../../src/ai/claude-code.js";
import { AIError, type AIProvider } from "../../../src/ai/types.js";
import {
  isAnalysisPrompt,
  sampleAnalysis,
  sampleAnalysisJson,
  sampleEmail,
  sampleEmailContext,
  sampleEmailJson,
  sampleSiteContext,
} from "../../fixtures/ai.js";

/** Fake OpenAI client that returns canned text based on the prompt flow. */
function fakeOpenAI(respond: (combined: string) => string): OpenAIChatClient {
  return {
    chat: {
      completions: {
        create: async ({ messages }) => {
          const combined = messages.map((m) => m.content).join("\n");
          return { choices: [{ message: { content: respond(combined) } }] };
        },
      },
    },
  };
}

/** Fake Claude runner that returns canned stdout based on the piped prompt. */
function fakeClaude(respond: (input: string) => string): ClaudeRunner {
  return async (_args, input) => ({ stdout: respond(input), stderr: "", code: 0 });
}

const cannedResponder = (text: string): string => (isAnalysisPrompt(text) ? sampleAnalysisJson : sampleEmailJson);

function buildProviders(respond: (text: string) => string): Record<string, AIProvider> {
  return {
    openai: createOpenAIProvider({ client: fakeOpenAI(respond) }),
    "claude-code": createClaudeCodeProvider({ run: fakeClaude(respond) }),
  };
}

describe("provider parity", () => {
  const providers = buildProviders(cannedResponder);

  for (const [name, provider] of Object.entries(providers)) {
    describe(name, () => {
      it("parses analysis JSON into the shared struct", async () => {
        const result = await provider.analyzeSite(sampleSiteContext);
        expect(result).toEqual(sampleAnalysis);
      });

      it("parses email JSON and computes wordCount itself", async () => {
        const result = await provider.draftEmail(sampleEmailContext);
        expect(result.subject).toBe(sampleEmail.subject);
        expect(result.body).toBe(sampleEmail.body);
        expect(result.wordCount).toBeGreaterThan(0);
      });
    });
  }

  it("both providers produce byte-identical analysis output", async () => {
    const [a, b] = await Promise.all([
      providers.openai!.analyzeSite(sampleSiteContext),
      providers["claude-code"]!.analyzeSite(sampleSiteContext),
    ]);
    expect(a).toEqual(b);
  });

  it("both providers produce identical email output", async () => {
    const [a, b] = await Promise.all([
      providers.openai!.draftEmail(sampleEmailContext),
      providers["claude-code"]!.draftEmail(sampleEmailContext),
    ]);
    expect(a).toEqual(b);
  });
});

describe("robustness", () => {
  it("extracts JSON even when the model wraps it in prose + code fences", async () => {
    const noisy = (text: string) =>
      isAnalysisPrompt(text)
        ? "Bien sûr, voici l'analyse :\n```json\n" + sampleAnalysisJson + "\n```\nBonne journée !"
        : sampleEmailJson;
    const providers = buildProviders(noisy);
    for (const provider of Object.values(providers)) {
      await expect(provider.analyzeSite(sampleSiteContext)).resolves.toEqual(sampleAnalysis);
    }
  });

  it("rejects an analysis that references a fabricated finding kind", async () => {
    const fabricated = JSON.stringify({
      ...sampleAnalysis,
      basedOnFindingKinds: ["totally-made-up"],
    });
    const providers = buildProviders(() => fabricated);
    for (const provider of Object.values(providers)) {
      await expect(provider.analyzeSite(sampleSiteContext)).rejects.toThrow(AIError);
    }
  });
});

describe("error handling", () => {
  it("openai: throws AIError on empty content", async () => {
    const provider = createOpenAIProvider({
      client: { chat: { completions: { create: async () => ({ choices: [{ message: { content: null } }] }) } } },
    });
    await expect(provider.analyzeSite(sampleSiteContext)).rejects.toThrow(/empty/i);
  });

  it("claude-code: throws AIError on non-zero exit", async () => {
    const provider = createClaudeCodeProvider({
      run: async () => ({ stdout: "", stderr: "boom", code: 1 }),
    });
    await expect(provider.analyzeSite(sampleSiteContext)).rejects.toThrow(/exited with code 1/);
  });

  it("openai: requires an API key when no client is injected", async () => {
    const provider = createOpenAIProvider({}); // no key, no client
    await expect(provider.analyzeSite(sampleSiteContext)).rejects.toThrow(/API key/i);
  });
});
