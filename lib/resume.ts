import { randomBytes } from "node:crypto";
import { PARSE_SYSTEM, parseUserMessage } from "@/prompts/parse.v1";
import { UserError } from "./errors";
import type { completeJson } from "./llm";
import { extractResumeText } from "./pdf";
import { groundProfile, isEmptyProfile, profileSchema, type Profile } from "./profile";
import { redact } from "./redact";

/** Keeps one parsing request well inside a free-tier tokens-per-minute limit. */
export const MAX_RESUME_CHARS = 12_000;

export async function parseResume(
  bytes: Uint8Array,
  llm: typeof completeJson,
  sessionId: string,
): Promise<{ profile: Profile; redactedText: string }> {
  const redactedText = redact(await extractResumeText(bytes));
  if (redactedText.length > MAX_RESUME_CHARS) {
    throw new UserError("Your resume has too much text for us to process. Please upload a shorter version.");
  }

  const profile = groundProfile(
    await llm({
      purpose: "parse",
      tier: "fast",
      system: PARSE_SYSTEM,
      user: parseUserMessage(redactedText, randomBytes(8).toString("hex")),
      schema: profileSchema,
      maxTokens: 3500,
      sessionId,
      input: { resumeText: redactedText },
    }),
    redactedText,
  );

  if (isEmptyProfile(profile)) {
    throw new UserError("We couldn't find skills or projects in that file. Please upload your resume.");
  }
  return { profile, redactedText };
}
