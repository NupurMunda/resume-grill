import resources from "@/data/resources.json";
import { errorResponse } from "@/lib/http";
import { ensureReport } from "@/lib/interview";
import { deps } from "@/lib/store";

export const maxDuration = 60;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(await ensureReport(deps, (await params).id, resources));
  } catch (error) {
    return errorResponse(error);
  }
}
