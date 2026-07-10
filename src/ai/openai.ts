import {
  AIError,
  assertGrounded,
  countWords,
  DraftedEmailSchema,
  parseJsonResponse,
  SiteAnalysisSchema,
  type AIProvider,
  type DraftedEmail,
  type EmailContext,
  type SiteAnalysis,
  type SiteContext,
} from "./types.js";
import { buildAnalysisPrompt, buildEmailPrompt, type Prompt } from "./prompts.js";

/** Minimal shape of the OpenAI SDK surface we use — lets tests inject a fake. */
export interface OpenAIChatClient {
  chat: {
    completions: {
      create(params: {
        model: string;
        messages: Array<{ role: "system" | "user"; content: string }>;
        response_format?: { type: "json_object" };
        temperature?: number;
      }): Promise<{ choices: Array<{ message: { content: string | null } }> }>;
    };
  };
}

export interface OpenAIProviderOptions {
  apiKey?: string;
  model?: string;
  temperature?: number;
  /** Inject a client (tests / custom base URL). If omitted, the SDK is used. */
  client?: OpenAIChatClient;
}

export function createOpenAIProvider(options: OpenAIProviderOptions = {}): AIProvider {
  const model = options.model ?? "gpt-4o-mini";
  const temperature = options.temperature ?? 0.5;

  let clientPromise: Promise<OpenAIChatClient> | undefined;
  const getClient = async (): Promise<OpenAIChatClient> => {
    if (options.client) return options.client;
    if (!clientPromise) {
      clientPromise = (async () => {
        if (!options.apiKey) throw new AIError("OpenAI provider requires an API key");
        const { default: OpenAI } = await import("openai");
        return new OpenAI({ apiKey: options.apiKey }) as unknown as OpenAIChatClient;
      })();
    }
    return clientPromise;
  };

  const complete = async (prompt: Prompt): Promise<string> => {
    const client = await getClient();
    let res;
    try {
      res = await client.chat.completions.create({
        model,
        temperature,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
      });
    } catch (err) {
      throw new AIError("OpenAI request failed", err);
    }
    const content = res.choices[0]?.message.content;
    if (!content) throw new AIError("OpenAI returned an empty response");
    return content;
  };

  return {
    name: "openai",
    async analyzeSite(input: SiteContext): Promise<SiteAnalysis> {
      const raw = await complete(buildAnalysisPrompt(input));
      const analysis = parseJsonResponse(SiteAnalysisSchema, raw, "analyzeSite");
      assertGrounded(analysis, input.findings);
      return analysis;
    },
    async draftEmail(input: EmailContext): Promise<DraftedEmail> {
      const raw = await complete(buildEmailPrompt(input));
      const base = parseJsonResponse(DraftedEmailSchema, raw, "draftEmail");
      return { ...base, wordCount: countWords(base.body) };
    },
  };
}
