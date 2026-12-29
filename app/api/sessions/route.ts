import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { checkAccessCode, errorResponse } from "@/lib/http";
import { completeJson } from "@/lib/llm";
import { MAX_PDF_BYTES } from "@/lib/pdf";
import { parseResume } from "@/lib/resume";
import { isLevel, isRole } from "@/lib/roles";
import { deleteExpiredSessions, expiryFrom, newSessionId } from "@/lib/sessions";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    if (Number(request.headers.get("content-length")) > MAX_PDF_BYTES + 64 * 1024) {
      throw new UserError("That file is over 2 MB. Please upload a smaller PDF.", 413);
    }
    const form = await request.formData();
    checkAccessCode(String(form.get("accessCode") ?? ""));
    if (form.get("consent") !== "yes") throw new UserError("Please accept resume processing to continue.");

    const role = form.get("role");
    if (!isRole(role)) throw new UserError("Please choose your role.");
    const level = form.get("level");
    if (!isLevel(level)) throw new UserError("Please choose your level.");
    const file = form.get("resume");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Please choose your resume PDF.");

    await deleteExpiredSessions();
    const id = newSessionId();
    const { profile, redactedText } = await parseResume(new Uint8Array(await file.arrayBuffer()), completeJson, id);

    // Neither the PDF nor the resume text is stored.
    await db().session.create({
      data: {
        id,
        level,
        role,
        profileJson: profile,
        retainConsent: form.get("retain") === "yes",
        expiresAt: expiryFrom(new Date()),
      },
    });

    return Response.json({ id, ...(process.env.SHOW_REDACTED_TEXT === "1" ? { redactedText } : {}) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
