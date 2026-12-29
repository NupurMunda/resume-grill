import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { errorResponse } from "@/lib/http";
import { isEmptyProfile, profileSchema } from "@/lib/profile";
import { deleteSession, findSession } from "@/lib/sessions";

type Context = { params: Promise<{ id: string }> };

const MAX_PROFILE_BYTES = 30_000;

/** Saves the profile after the user has reviewed it. */
export async function PUT(request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const session = await findSession(id);
    if (!session) throw new UserError("This session no longer exists.", 404);
    if (session.status !== "REVIEW" && session.status !== "READY") {
      throw new UserError("Your interview has started, so these details can't change.", 409);
    }

    const body = await request.text();
    if (body.length > MAX_PROFILE_BYTES) throw new UserError("That's too much text. Please shorten some items.", 413);
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      throw new UserError("Invalid request.");
    }
    const parsed = profileSchema.safeParse(json);
    if (!parsed.success) throw new UserError("Invalid request.");
    if (isEmptyProfile(parsed.data)) throw new UserError("Keep at least one skill or project.");

    await db().session.update({ where: { id }, data: { profileJson: parsed.data, status: "READY" } });
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    await deleteSession((await params).id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
