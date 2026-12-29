import { errorResponse } from "@/lib/http";
import { endInterview } from "@/lib/interview";
import { deps } from "@/lib/store";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(await endInterview(deps, (await params).id));
  } catch (error) {
    return errorResponse(error);
  }
}
