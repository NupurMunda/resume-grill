import Link from "next/link";
import { redirect } from "next/navigation";
import { profileSchema } from "@/lib/profile";
import { findSession } from "@/lib/sessions";
import Review from "./review";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await findSession((await params).id);
  if (!session) {
    return (
      <>
        <h1>Session not found</h1>
        <p>It may have been deleted or have expired.</p>
        <p><Link href="/">Start again</Link></p>
      </>
    );
  }
  // The profile is fixed once the interview starts.
  if (session.status === "INTERVIEW") redirect(`/s/${session.id}/interview`);
  if (session.status === "DONE") redirect(`/s/${session.id}/report`);
  return (
    <Review id={session.id} initial={profileSchema.parse(session.profileJson)} saved={session.status === "READY"} />
  );
}
