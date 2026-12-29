"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function UploadForm({ needsCode }: { needsCode: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("resume");
    if (file instanceof File && file.size > 2 * 1024 * 1024) return setError("That file is over 2 MB.");

    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/sessions", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (data.redactedText) sessionStorage.setItem(`redacted:${data.id}`, data.redactedText);
      router.push(`/s/${data.id}`);
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "Upload failed. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label htmlFor="resume">Resume (PDF, up to 2 MB and 4 pages)</label>
      <input id="resume" name="resume" type="file" accept="application/pdf" required />

      <label htmlFor="level">Level</label>
      <select id="level" name="level" defaultValue="SDE1">
        <option value="STUDENT">Student</option>
        <option value="SDE1">SDE1</option>
        <option value="SDE2">SDE2</option>
      </select>

      {needsCode && (
        <>
          <label htmlFor="accessCode">Access code</label>
          <input id="accessCode" name="accessCode" type="password" required autoComplete="off" />
        </>
      )}

      <label className="check">
        <input type="checkbox" name="consent" value="yes" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          Required: I am 18 or older, and I agree that my resume text (with contact details removed) and my answers are
          processed by Groq, an AI provider, in the US.
        </span>
      </label>
      <label className="check">
        <input type="checkbox" name="retain" value="yes" />
        <span>
          Optional: keep my questions, answers and scores, with names and contacts removed as far as possible, for up to
          12 months to improve the scoring. I can withdraw at any time.
        </span>
      </label>

      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" disabled={busy || !consent}>{busy ? "Reading your resume…" : "Upload"}</button>
      </div>
    </form>
  );
}
