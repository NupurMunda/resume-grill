import { createHash, timingSafeEqual } from "node:crypto";
import { UserError } from "./errors";
import { LlmOutputError, LlmRateLimitError } from "./llm";
import { isMock } from "./mock";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Until booking ships, a shared code keeps strangers from using up the model quota. */
export function checkAccessCode(given: string, env: Record<string, string | undefined> = process.env) {
  const expected = env.ACCESS_CODE;
  if (!expected) {
    // Fail closed on a public deployment that forgot to set it.
    if (env.VERCEL && !isMock(env)) throw new UserError("Uploads are switched off until an access code is configured.", 503);
    return;
  }
  if (!timingSafeEqual(digest(given), digest(expected))) throw new UserError("That access code isn't right.", 403);
}

export function errorResponse(error: unknown): Response {
  if (error instanceof UserError) return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof LlmRateLimitError) {
    const wait = error.retryAfterSeconds;
    const when = wait < 90 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minutes`;
    return Response.json(
      { error: `We're at our free usage limit. Please try again in ${when}.`, retryAfterSeconds: wait },
      { status: 429, headers: { "Retry-After": String(wait) } },
    );
  }
  if (error instanceof LlmOutputError) {
    return Response.json({ error: "The AI gave an unreadable answer. Please try again." }, { status: 502 });
  }
  // Never log request content; the error name and message are enough to debug.
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : "Unknown error");
  return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}
