import { isMock } from "@/lib/mock";
import { Avatar, Identity } from "./interviewer";
import UploadForm from "./upload-form";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <header className="topbar"><span>Resume round</span></header>
      <div className="hero">
        <Avatar small />
        <Identity />
      </div>
      <h1>Practise your resume round</h1>
      <p>
        Upload your resume, answer questions about it in a 20-minute voice interview, and get a report on where you are weak
        and how to improve.
      </p>
      <p className="muted">
        Your PDF and your voice recordings are never stored. Email, phone, links and address are removed before any AI sees the text. Everything is
        deleted after 7 days.
      </p>
      <UploadForm needsCode={Boolean(process.env.ACCESS_CODE || (process.env.VERCEL && !isMock()))} />
    </>
  );
}
