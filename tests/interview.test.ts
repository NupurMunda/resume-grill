import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endInterview, ensureReport, getState, startInterview, submitAnswer, type Deps } from "@/lib/interview";
import { completeJson, llmClient, LlmRateLimitError } from "@/lib/llm";
import { isMock, MOCK_TRANSCRIPT } from "@/lib/mock";
import { transcribe } from "@/lib/transcribe";
import { memoryStore, newSession, testDeps } from "./memory-store";

beforeEach(() => vi.stubEnv("MOCK_LLM", "1"));
afterEach(() => vi.unstubAllEnvs());

/** completeJson in MOCK_LLM mode: the same scripted replies the app uses. */
const scripted = () => testDeps(memoryStore(newSession()), completeJson);

async function runToEnd(deps: Deps) {
  let state = await startInterview(deps, "s");
  const questions: string[] = [];
  while (state.status === "question") {
    questions.push(state.question);
    state = await submitAnswer(deps, "s", state.number, "typed", "An answer");
  }
  return questions;
}

describe("mock mode", () => {
  it("is on for MOCK_LLM=1 and by default on Vercel previews only", () => {
    expect(isMock({ MOCK_LLM: "1" })).toBe(true);
    expect(isMock({ VERCEL_ENV: "preview" })).toBe(true);
    expect(isMock({ VERCEL_ENV: "preview", MOCK_LLM: "0" })).toBe(false);
    expect(isMock({ VERCEL_ENV: "production" })).toBe(false);
  });

  it("never builds a model client, and fakes transcripts", async () => {
    expect(() => llmClient()).toThrow(/must not call/);
    await expect(transcribe(new Blob(["x"], { type: "audio/webm" }), "")).resolves.toBe(MOCK_TRANSCRIPT);
  });
});

describe("interview", () => {
  it("runs from start to report without showing scores on the way", async () => {
    const { deps } = scripted();
    const first = await startInterview(deps, "s");
    expect(Object.keys(first).sort()).toEqual(["answer", "number", "question", "remainingMs", "status", "total"]);

    const questions = await runToEnd(deps);
    expect(questions.length).toBeGreaterThan(5);
    expect(questions.length).toBeLessThanOrEqual(12);
    expect(new Set(questions).size).toBe(questions.length);
    expect((await deps.store.getSession("s"))!.endReason).toBe("completed");

    const report = await ensureReport(deps, "s", [{ skill: "kafka", level: "l1", title: "Kafka docs", url: "https://example.org" }]);
    expect(report.questions).toHaveLength(questions.length);
    expect(report.overall).toBeGreaterThan(1);
    expect(report.topics.find((t) => t.name === "Kafka")?.resources).toHaveLength(1);
    expect(report.redFlags.length).toBeGreaterThanOrEqual(0);
  });

  it("scores skip and I don't know as 1 without a model call", async () => {
    const llm = vi.fn(completeJson) as unknown as Deps["llm"] & ReturnType<typeof vi.fn>;
    const store = memoryStore(newSession());
    const { deps } = testDeps(store, llm);
    await startInterview(deps, "s");
    await submitAnswer(deps, "s", 1, "skip", "");
    await submitAnswer(deps, "s", 2, "idk", "");
    expect(llm.mock.calls.map((c: any) => c[0].purpose)).toEqual(["question", "question", "question"]);
    expect(store.turns.slice(0, 2).map((t) => t.score)).toEqual([1, 1]);
    expect(store.turns[2].topicIndex).toBe(1); // two low scores move to the next topic
  });

  it("keeps the answer when the model is rate limited, then resumes without charging the wait", async () => {
    let limited = true;
    const llm = (async (request) => {
      if (request.purpose === "score" && limited) throw new LlmRateLimitError(300);
      return completeJson(request);
    }) as Deps["llm"];
    const store = memoryStore(newSession());
    const { deps, clock } = testDeps(store, llm);
    await startInterview(deps, "s");

    await expect(submitAnswer(deps, "s", 1, "voice", "My answer")).rejects.toBeInstanceOf(LlmRateLimitError);
    expect(store.turns[0].answer).toBe("My answer");
    expect(await getState(deps, "s")).toMatchObject({ number: 1, answer: "My answer" });

    limited = false;
    clock.time = 300_000;
    const state = await submitAnswer(deps, "s", 1, "voice", "My answer");
    expect(state).toMatchObject({ number: 2, remainingMs: 20 * 60_000 });
  });

  it("ignores a double submit, finishes on time up and records an early end", async () => {
    const a = scripted();
    await startInterview(a.deps, "s");
    await submitAnswer(a.deps, "s", 1, "typed", "one");
    expect(await submitAnswer(a.deps, "s", 1, "typed", "again")).toMatchObject({ number: 2 });

    a.clock.time = 21 * 60_000;
    expect(await submitAnswer(a.deps, "s", 2, "typed", "last one")).toEqual({ status: "done" });
    expect((await a.deps.store.getSession("s"))!.endReason).toBe("time");

    const b = scripted();
    await startInterview(b.deps, "s");
    await endInterview(b.deps, "s");
    expect((await b.deps.store.getSession("s"))!.endReason).toBe("ended_early");
    expect((await ensureReport(b.deps, "s", [])).overall).toBeNull();
  });

  it("rejects empty or oversized answers and an unreviewed session", async () => {
    const { deps } = scripted();
    await startInterview(deps, "s");
    await expect(submitAnswer(deps, "s", 1, "typed", "  ")).rejects.toThrow(/Type or record/);
    await expect(submitAnswer(deps, "s", 1, "typed", "x".repeat(2001))).rejects.toThrow(/under 2000/);
    const fresh = testDeps(memoryStore(newSession({ status: "REVIEW" })), completeJson);
    await expect(startInterview(fresh.deps, "s")).rejects.toThrow(/check your details/);
  });
});
