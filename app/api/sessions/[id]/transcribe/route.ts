import { UserError } from "@/lib/errors";
import { errorResponse } from "@/lib/http";
import { getState, offTheClock } from "@/lib/interview";
import { deps } from "@/lib/store";
import { audioExtension, MAX_AUDIO_BYTES, transcribe } from "@/lib/transcribe";

export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    // Only during an interview, so this can't be used as a free transcription service.
    if ((await getState(deps, id)).status !== "question") throw new UserError("No question is waiting for an answer.", 409);
    if (Number(request.headers.get("content-length")) > MAX_AUDIO_BYTES + 64 * 1024) {
      throw new UserError("That recording is too long. Please record a shorter answer.", 413);
    }
    const audio = (await request.formData()).get("audio");
    if (!(audio instanceof File) || audio.size === 0) throw new UserError("The recording was empty. Please try again.");
    if (audio.size > MAX_AUDIO_BYTES) throw new UserError("That recording is too long. Please record a shorter answer.", 413);
    if (!audioExtension(audio.type)) throw new UserError("This browser's audio format isn't supported. Please type your answer.", 415);

    const session = await deps.store.getSession(id);
    const hint = session!.profile.skills.map((s) => s.name).join(", ").slice(0, 600);
    const text = await offTheClock(deps, id, () => transcribe(audio, hint));
    if (!text) throw new UserError("We couldn't hear anything. Please record again or type your answer.", 422);
    return Response.json({ text, received: { bytes: audio.size, type: audio.type } });
  } catch (error) {
    return errorResponse(error);
  }
}
