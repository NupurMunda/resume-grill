import { z } from "zod";
import { UserError } from "@/lib/errors";
import { errorResponse } from "@/lib/http";
import { submitAnswer } from "@/lib/interview";
import { deps } from "@/lib/store";

export const maxDuration = 60;

const body = z.object({ number: z.number().int(), kind: z.enum(["voice", "typed", "skip", "idk"]), answer: z.string().max(10_000) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new UserError("Invalid request.");
    const { number, kind, answer } = parsed.data;
    return Response.json(await submitAnswer(deps, (await params).id, number, kind, answer));
  } catch (error) {
    return errorResponse(error);
  }
}
