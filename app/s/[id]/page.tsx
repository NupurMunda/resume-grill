import Link from "next/link";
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
  return (
    <Review id={session.id} initial={profileSchema.parse(session.profileJson)} saved={session.status === "READY"} />
  );
}
