import UploadForm from "./upload-form";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <h1>Practise your resume round</h1>
      <p>
        Upload your resume, answer questions about it in a 20-minute text interview, and get a report on where you are weak
        and how to improve.
      </p>
      <p className="muted">
        Your PDF is never stored. Email, phone, links and address are removed before any AI sees the text. Everything is
        deleted after 7 days.
      </p>
      <UploadForm needsCode={Boolean(process.env.ACCESS_CODE || process.env.VERCEL)} />
    </>
  );
}
