import { describe, expect, it, vi } from "vitest";
import { checkAccessCode, errorResponse } from "@/lib/http";
import { LlmRateLimitError } from "@/lib/llm";
import { groundProfile, type Profile } from "@/lib/profile";
import { parseResume } from "@/lib/resume";
import { isLevel, isRole, START_DIFFICULTY } from "@/lib/roles";
import { makePdf, SAMPLE_RESUME } from "./make-pdf";

const profile: Profile = {
  skills: [{ name: "Kafka", evidence: "order pipeline" }, { name: "Kubernetes", evidence: "" }],
  projects: [{ name: "Splitwise Lite", summary: "", tech: ["React"], claims: ["cut latency 40%", "served 5000 users"] }],
  experience: [],
};

/** The model is mocked in every test. */
const mockLlm = (result: unknown) => vi.fn(async (_request: unknown) => result) as unknown as Parameters<typeof parseResume>[1] & ReturnType<typeof vi.fn>;

describe("parseResume", () => {
  it("sends only redacted text to the model", async () => {
    const llm = mockLlm(profile);
    await parseResume(makePdf([SAMPLE_RESUME]), llm, "session");
    const sent = JSON.stringify(llm.mock.calls[0][0]);
    expect(sent).toContain("Kafka");
    for (const secret of ["Asha", "example.com", "98765", "MG Road"]) expect(sent).not.toContain(secret);
  });

  it("drops skills and numbers the resume doesn't support", () => {
    const grounded = groundProfile(profile, SAMPLE_RESUME.join("\n"));
    expect(grounded.skills.map((s) => s.name)).toEqual(["Kafka"]);
    expect(grounded.projects[0].claims).toEqual(["cut latency 40%"]);
  });

  it.each([
    ["not a PDF", new TextEncoder().encode("hello"), /upload a PDF/],
    ["too large", new Uint8Array(2 * 1024 * 1024 + 1), /over 2 MB/],
    ["too many pages", makePdf(Array(5).fill(SAMPLE_RESUME)), /4 pages or fewer/],
    ["no text", makePdf([[]]), /couldn't find text/],
    ["damaged", new TextEncoder().encode("%PDF-garbage"), /couldn't open|couldn't find text/],
  ])("rejects a file that is %s without calling the model", async (_, bytes, message) => {
    const llm = mockLlm(profile);
    await expect(parseResume(bytes, llm, "s")).rejects.toThrow(message);
    expect(llm).not.toHaveBeenCalled();
  });
});

describe("roles and levels", () => {
  it("accepts AI roles and interns, and nothing unknown", () => {
    expect(["SDE", "AI_ENGINEER", "GENAI_ENGINEER", "MLOPS_ENGINEER"].every(isRole)).toBe(true);
    expect(isLevel("INTERN")).toBe(true);
    for (const bad of ["CEO", "toString", null]) expect(isRole(bad) || isLevel(bad)).toBe(false);
    expect(START_DIFFICULTY.INTERN).toBe(1);
  });
});

describe("access code and errors", () => {
  it("requires the code when set, and fails closed on Vercel without one", () => {
    expect(() => checkAccessCode("wrong", { ACCESS_CODE: "right" })).toThrow(/isn't right/);
    expect(() => checkAccessCode("right", { ACCESS_CODE: "right" })).not.toThrow();
    expect(() => checkAccessCode("", { VERCEL: "1" })).toThrow(/switched off/);
    expect(() => checkAccessCode("", {})).not.toThrow();
  });

  it("turns a rate limit into a friendly 429", async () => {
    const response = errorResponse(new LlmRateLimitError(600));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("600");
    expect((await response.json()).error).toContain("10 minutes");
  });
});
