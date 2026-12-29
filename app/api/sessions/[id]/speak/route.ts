import { isAriaLine } from "@/lib/call";
import { UserError } from "@/lib/errors";
import { errorResponse } from "@/lib/http";
import { getState } from "@/lib/interview";
import { deps } from "@/lib/store";
import { synthesize } from "@/lib/tts";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const text = String((await request.json().catch(() => ({}))).text ?? "");
    const state = await getState(deps, id);
    // Only Aria's own lines, so this can't be used to turn any text into speech on our free quota.
    const current = state.status === "question" && state.question === text;
    if (!current && !isAriaLine(text)) throw new UserError("That isn't something the interviewer says.", 403);

    const speech = await synthesize(text);
    if (!speech.ok) return new Response(null, { status: speech.status });
    return new Response(speech.audio, {
      headers: { "Content-Type": "audio/mpeg", "X-Voice": speech.voice, "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
