"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Identity } from "@/app/interviewer";
import type { Report } from "@/lib/report";

export default function ReportView({ id }: { id: string }) {
  const router = useRouter();
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const asked = useRef(false);

  const load = useCallback(async () => {
    setError("");
    const response = await fetch(`/api/sessions/${id}/report`, { method: "POST" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return setError(data.error || "Could not build your report.");
    setReport(data);
  }, [id]);

  useEffect(() => {
    if (!asked.current) {
      asked.current = true;
      load();
    }
  }, [load]);

  async function deleteData() {
    if (!confirm("Delete your data? This can't be undone.")) return;
    const response = await fetch(`/api/sessions/${id}`, { method: "DELETE" });
    if (!response.ok) return setError("Could not delete. Please try again.");
    sessionStorage.clear();
    router.push("/");
  }

  if (!report) {
    return error ? (
      <>
        <p className="error" role="alert">{error}</p>
        <div className="actions"><button type="button" onClick={load}>Try again</button></div>
      </>
    ) : <p role="status">Writing your report…</p>;
  }

  const list = (items: string[]) => <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul>;

  return (
    <>
      <header className="topbar"><span>Resume round</span></header>
      <div className="hero">
        <Avatar small />
        <Identity />
      </div>
      <h1>Your report</h1>
      {report.overall === null ? <p>No questions were answered, so there is nothing to score.</p> : (
        <>
          <p className="overall"><strong>{report.overall}</strong> out of 5 overall</p>
          {report.topics.map((t) => (
            <div className="card" key={t.name}>
              <p><strong>{t.name}</strong>: {t.score} / 5</p>
              {t.resources.length
                ? <ul>{t.resources.map((r) => <li key={r.url}><a href={r.url} rel="noreferrer" target="_blank">{r.title}</a></li>)}</ul>
                : <p className="muted">Search for: “{t.search}”</p>}
            </div>
          ))}
          <h2>Strengths</h2>{list(report.strengths)}
          <h2>Gaps</h2>{list(report.gaps)}
          {report.redFlags.length > 0 && (
            <>
              <h2>Resume red flags</h2>
              <p className="muted">Claims you could not yet defend:</p>
              {list(report.redFlags.map((f) => `${f.topic}: ${f.question}`))}
            </>
          )}
          <h2>Question by question</h2>
          {report.questions.map((q) => (
            <details className="card" key={q.number}>
              <summary>{q.number}. {q.question} ({q.score}/5)</summary>
              <p><strong>Your answer:</strong> {q.answer}</p>
              {q.missed.length > 0 && <p><strong>Missed:</strong> {q.missed.join("; ")}</p>}
              <p><strong>A better answer:</strong> {q.better}</p>
            </details>
          ))}
          <h2>3-day plan</h2>
          {report.plan.map((d) => <div key={d.day}><strong>Day {d.day}</strong>{list(d.tasks)}</div>)}
          <h2>Full transcript</h2>
          <details className="card">
            <summary>Show everything that was asked and answered</summary>
            {report.questions.map((q) => (
              <div key={q.number}>
                <p><strong>Interviewer:</strong> {q.question}</p>
                <p><strong>You:</strong> {q.answer}</p>
              </div>
            ))}
          </details>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions"><button type="button" className="danger" onClick={deleteData}>Delete my data</button></div>
    </>
  );
}
