import { redirect } from "next/navigation";
import { getState } from "@/lib/interview";
import { isMock } from "@/lib/mock";
import { findSession } from "@/lib/sessions";
import { deps } from "@/lib/store";
import Interview from "./interview";

export default async function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await findSession(id);
  if (!session) redirect(`/s/${id}`);
  if (session.status === "REVIEW") redirect(`/s/${id}`);
  const state = await getState(deps, id);
  // Scores, expected points and the transcript stay on the server until the report.
  if (state.status === "done") redirect(`/s/${id}/report`);
  return <Interview id={id} initial={state} mock={isMock()} allowTools={process.env.VERCEL_ENV !== "production"} />;
}
