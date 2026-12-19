import "server-only";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import type { z } from "zod";

/**
 * Divyam AI: OpenAI-compatible LLM router. The account currently exposes one
 * model (divyam-as/claude-opus-5-5) at 50% of frontier price, so every call
 * here is worth caching and keeping small.
 */

let client: OpenAI | null = null;

export function divyam(): OpenAI {
  if (!client) {
    const apiKey = process.env.DIVYAM_API_KEY;
    if (!apiKey) throw new Error("DIVYAM_API_KEY is not set (see web/.env.example)");
    client = new OpenAI({
      apiKey,
      baseURL: process.env.DIVYAM_BASE_URL ?? "https://api.preview.divyam.ai/v1",
      timeout: 120_000,
      maxRetries: 2,
    });
  }
  return client;
}

export const MODELS = {
  fast: process.env.DIVYAM_MODEL_FAST || "divyam-as/claude-opus-5-5",
  smart: process.env.DIVYAM_MODEL_SMART || "divyam-as/claude-opus-5-5",
};

export function llmEnabled(): boolean {
  return Boolean(process.env.DIVYAM_API_KEY);
}

export interface Usage {
  prompt_tokens: number;
  completion_tokens: number;
}

/** Chat completion constrained to a zod schema. Returns parsed, validated output. */
export async function jsonCompletion<S extends z.ZodType>(opts: {
  schema: S;
  schemaName: string;
  system: string;
  user: string;
  model?: string;
  maxTokens?: number;
}): Promise<{ data: z.infer<S>; usage: Usage }> {
  const res = await divyam().chat.completions.create({
    model: opts.model ?? MODELS.smart,
    max_tokens: opts.maxTokens ?? 3000,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.user },
    ],
    response_format: zodResponseFormat(opts.schema, opts.schemaName),
  });
  const choice = res.choices[0];
  const raw = choice?.message?.content ?? "";
  if (choice?.finish_reason === "length") {
    throw new Error(`LLM output truncated (max_tokens=${opts.maxTokens ?? 3000})`);
  }
  const json = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  const data = opts.schema.parse(json);
  return {
    data,
    usage: {
      prompt_tokens: res.usage?.prompt_tokens ?? 0,
      completion_tokens: res.usage?.completion_tokens ?? 0,
    },
  };
}
