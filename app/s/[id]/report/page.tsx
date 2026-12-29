import { redirect } from "next/navigation";
import { isMock } from "@/lib/mock";
import { findSession } from "@/lib/sessions";
import ReportView from "./report";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await findSession(id);
  if (!session) redirect(`/s/${id}`);
  if (session.status !== "DONE") redirect(`/s/${id}/interview`);
  return <ReportView id={id} mock={isMock()} />;
}
