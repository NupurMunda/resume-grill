import OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { completeJsonWith, LlmOutputError, LlmRateLimitError, type LlmDeps } from "@/lib/llm";

const reply = (content: string, finish = "stop") =>
  ({ choices: [{ finish_reason: finish, message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) as unknown as OpenAI.ChatCompletion;

const apiError = (status: number, headers: Record<string, string> = {}, message = "error") =>
  OpenAI.APIError.generate(status, { error: { message } }, message, new Headers(headers));

function setup(...results: (OpenAI.ChatCompletion | Error)[]) {
  const create = vi.fn<LlmDeps["create"]>(async () => {
    const next = results.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  const deps: LlmDeps = { create, log: vi.fn(async () => {}), sleep: vi.fn(async () => {}), env: { MODEL_FAST: "small", MODEL_SMART: "big" } };
  return { deps, create };
}

const request = { purpose: "test", tier: "fast" as const, system: "s", user: "u", schema: z.object({ ok: z.boolean() }), maxTokens: 100 };

describe("completeJson", () => {
  it("returns validated JSON, asks for a strict schema and logs tokens only", async () => {
    const { deps, create } = setup(reply('{"ok":true}'));
    await expect(completeJsonWith(deps, request)).resolves.toEqual({ ok: true });
    const body = create.mock.calls[0][0];
    expect(body.model).toBe("small");
    expect(body.response_format).toMatchObject({ type: "json_schema", json_schema: { strict: true, schema: { additionalProperties: false, required: ["ok"] } } });
    expect(deps.log).toHaveBeenCalledWith({ sessionId: undefined, purpose: "test", model: "small", inputTokens: 10, outputTokens: 5, latencyMs: expect.any(Number) });
  });

  it("works with providers that only have plain JSON mode", async () => {
    const { deps, create } = setup(reply('{"ok":true}'));
    deps.env.LLM_JSON_MODE = "object";
    await completeJsonWith(deps, request);
    expect(create.mock.calls[0][0].response_format).toEqual({ type: "json_object" });
    expect(String(create.mock.calls[0][0].messages[0].content)).toContain('"ok"');
  });

  it.each([
    ["bad JSON", reply("nope")],
    ["wrong shape", reply('{"ok":"yes"}')],
    ["cut off", reply('{"ok":true}', "length")],
    ["provider schema failure", apiError(400, {}, "json_validate_failed")],
  ])("retries once after %s", async (_, bad) => {
    const { deps, create } = setup(bad, reply('{"ok":false}'));
    await expect(completeJsonWith(deps, request)).resolves.toEqual({ ok: false });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("gives up after two bad replies", async () => {
    const { deps } = setup(reply("x"), reply("y"));
    await expect(completeJsonWith(deps, request)).rejects.toBeInstanceOf(LlmOutputError);
  });

  it("waits out a short rate limit", async () => {
    const { deps } = setup(apiError(429, { "retry-after": "3" }), reply('{"ok":true}'));
    await expect(completeJsonWith(deps, request)).resolves.toEqual({ ok: true });
    expect(deps.sleep).toHaveBeenCalledWith(3000);
  });

  it("hands a long rate limit to the caller", async () => {
    const { deps } = setup(apiError(429, { "retry-after": "900" }));
    await expect(completeJsonWith(deps, request)).rejects.toMatchObject(new LlmRateLimitError(900));
    expect(deps.sleep).not.toHaveBeenCalled();
  });

  it("does not retry other errors", async () => {
    const { deps, create } = setup(apiError(401));
    await expect(completeJsonWith(deps, request)).rejects.toMatchObject({ status: 401 });
    expect(create).toHaveBeenCalledTimes(1);
  });
});
