import { errorResponse } from "@/lib/http";
import { startInterview } from "@/lib/interview";
import { deps } from "@/lib/store";

export const maxDuration = 60;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(await startInterview(deps, (await params).id));
  } catch (error) {
    return errorResponse(error);
  }
}
