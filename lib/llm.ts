import OpenAI from "openai";
import { z } from "zod";
import { isMock, mockReply } from "./mock";

/** The only place that talks to a model. Works with any OpenAI-compatible API. */

export type ModelTier = "fast" | "smart";

export type JsonRequest<T> = {
  purpose: string;
  tier: ModelTier;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  maxTokens: number;
  sessionId?: string;
  /** The same facts as `user`, structured. Only MOCK_LLM mode reads it. */
  input?: unknown;
};

export type LlmUsage = {
  sessionId?: string;
  purpose: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
};

export class LlmRateLimitError extends Error {
  constructor(public retryAfterSeconds: number) {
    super(`Rate limited, retry after ${retryAfterSeconds}s`);
  }
}

export class LlmOutputError extends Error {}

export const rateLimitFrom = (error: unknown) => new LlmRateLimitError(retryAfter(error));

export type LlmDeps = {
  create: (body: OpenAI.ChatCompletionCreateParamsNonStreaming) => Promise<OpenAI.ChatCompletion>;
  log: (usage: LlmUsage) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  env: Record<string, string | undefined>;
};

/** Longest we make a user wait inside one request before handing the wait to the UI. */
const MAX_WAIT_SECONDS = 20;

function required(env: LlmDeps["env"], name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function responseFormat(mode: string, name: string, schema: z.ZodType) {
  if (mode === "object") return { type: "json_object" as const };
  const { $schema: _, ...jsonSchema } = z.toJSONSchema(schema);
  return {
    type: "json_schema" as const,
    json_schema: { name, strict: mode === "strict", schema: jsonSchema },
  };
}

function retryAfter(error: unknown): number {
  const header = error instanceof OpenAI.APIError ? error.headers?.get("retry-after") : null;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
}

/** Providers report a failed JSON schema as a 400 rather than as a reply. */
function isSchemaFailure(error: unknown): boolean {
  return error instanceof OpenAI.APIError && error.status === 400 && /json|schema/i.test(`${error.code} ${error.message}`);
}

export async function completeJsonWith<T>(deps: LlmDeps, request: JsonRequest<T>): Promise<T> {
  const model = required(deps.env, request.tier === "fast" ? "MODEL_FAST" : "MODEL_SMART");
  const mode = deps.env.LLM_JSON_MODE || "strict";
  const effort = deps.env.LLM_REASONING_EFFORT;

  // Plain JSON mode carries no schema, so the model has to be told the shape.
  const system =
    mode === "object"
      ? `${request.system}\n\nReply with JSON matching this schema:\n${JSON.stringify(z.toJSONSchema(request.schema))}`
      : request.system;

  const body: OpenAI.ChatCompletionCreateParamsNonStreaming = {
    model,
    max_completion_tokens: request.maxTokens,
    messages: [
      { role: "system", content: system },
      { role: "user", content: request.user },
    ],
    response_format: responseFormat(mode, request.purpose, request.schema),
    ...(effort ? { reasoning_effort: effort as OpenAI.ReasoningEffort } : {}),
  };

  let badReplies = 0;
  let waited = false;

  for (;;) {
    const started = Date.now();
    let completion: OpenAI.ChatCompletion;
    try {
      completion = await deps.create(body);
    } catch (error) {
      if (error instanceof OpenAI.APIError && error.status === 429) {
        const seconds = retryAfter(error);
        if (waited || seconds > MAX_WAIT_SECONDS) throw new LlmRateLimitError(seconds);
        waited = true;
        await deps.sleep(seconds * 1000);
        continue;
      }
      if (isSchemaFailure(error)) {
        if (++badReplies > 1) throw new LlmOutputError("Model output did not match the schema");
        continue;
      }
      throw error;
    }

    await deps
      .log({
        sessionId: request.sessionId,
        purpose: request.purpose,
        model,
        inputTokens: completion.usage?.prompt_tokens ?? 0,
        outputTokens: completion.usage?.completion_tokens ?? 0,
        latencyMs: Date.now() - started,
      })
      .catch((error) => console.error("Could not log LLM usage", error));

    const choice = completion.choices[0];
    if (choice?.finish_reason === "stop" && choice.message.content) {
      try {
        const parsed = request.schema.safeParse(JSON.parse(choice.message.content));
        if (parsed.success) return parsed.data;
      } catch {
        // invalid JSON: fall through to the retry
      }
    }
    if (++badReplies > 1) throw new LlmOutputError("Model returned an unusable reply twice");
  }
}

export function llmClient(): OpenAI {
  if (isMock()) throw new Error("MOCK_LLM mode must not call a model");
  return new OpenAI({
    baseURL: required(process.env, "LLM_BASE_URL"),
    apiKey: required(process.env, "LLM_API_KEY"),
    maxRetries: 0, // retries are handled above
    timeout: 45_000,
  });
}

export async function completeJson<T>(request: JsonRequest<T>): Promise<T> {
  if (isMock()) return request.schema.parse(mockReply(request.purpose, request.input));
  const client = llmClient();
  return completeJsonWith(
    {
      create: (body) => client.chat.completions.create(body),
      log: async (usage) => {
        const { db } = await import("./db");
        await db().llmLog.create({ data: usage });
      },
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      env: process.env,
    },
    request,
  );
}
