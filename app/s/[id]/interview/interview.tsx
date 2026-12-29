"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { AnswerKind, InterviewState } from "@/lib/interview";
import { speak, stopSpeaking } from "@/app/speech";
import { MAX_RECORD_SECONDS, useRecorder } from "@/app/use-recorder";

const MAX_CHARS = 2000;
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export default function Interview({ id, initial, mock }: { id: string; initial: InterviewState; mock: boolean }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [started, setStarted] = useState(false); // needs a tap before phones will play audio
  const [answer, setAnswer] = useState(initial.status === "question" ? initial.answer : "");
  const [spoken, setSpoken] = useState(false);
  const [busy, setBusy] = useState<"" | "start" | "submit" | "transcribe">("");
  const [error, setError] = useState("");
  const [left, setLeft] = useState(initial.status === "question" ? initial.remainingMs : 0);
  const [playback, setPlayback] = useState<{ url: string; note: string } | null>(null);

  const question = state.status === "question" ? state : null;
  const number = question?.number ?? 0;
  const draftKey = `draft:${id}:${number}`;

  const api = useCallback(
    async (path: string, body?: BodyInit) => {
      const response = await fetch(`/api/sessions/${id}/${path}`, { method: "POST", body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
      return data;
    },
    [id],
  );

  const recorder = useRecorder(async (audio) => {
    setBusy("transcribe");
    setError("");
    try {
      const form = new FormData();
      form.set("audio", audio, "answer");
      const data = await api("transcribe", form);
      setAnswer(data.text);
      setSpoken(true);
      if (mock) {
        // Test mode only, and only on this device: lets you hear that the mic really worked.
        setPlayback({ url: URL.createObjectURL(audio), note: `${data.received.type}, ${Math.ceil(data.received.bytes / 1024)} KB` });
      }
    } catch (caught) {
      setError((caught as Error).message);
    }
    setBusy("");
  });

  // Restore a half-written answer after a refresh.
  useEffect(() => {
    const draft = number && sessionStorage.getItem(draftKey);
    if (draft) setAnswer(draft);
  }, [draftKey, number]);

  useEffect(() => {
    if (number && answer) sessionStorage.setItem(draftKey, answer);
  }, [answer, draftKey, number]);

  // The clock pauses while we are busy; the server keeps the real count.
  useEffect(() => {
    if (!question || busy) return;
    const timer = setInterval(() => setLeft((ms) => Math.max(0, ms - 1000)), 1000);
    return () => clearInterval(timer);
  }, [question, busy]);

  useEffect(() => () => stopSpeaking(), []);

  function show(next: InterviewState) {
    if (next.status === "done") return router.push(`/s/${id}/report`);
    if (next.status !== "question") return;
    setState(next);
    setLeft(next.remainingMs);
    if (next.number !== number) {
      sessionStorage.removeItem(draftKey);
      setAnswer(next.answer);
      setSpoken(false);
      setPlayback(null);
      speak(next.question);
    }
  }

  async function start() {
    setStarted(true);
    setError("");
    if (question) return speak(question.question); // resuming after a refresh
    speak("Let's begin."); // unlocks audio while we still have the tap
    setBusy("start");
    try {
      const next: InterviewState = await api("interview");
      if (next.status === "question") speak(next.question);
      setState(next);
      if (next.status === "question") setLeft(next.remainingMs);
    } catch (caught) {
      setError((caught as Error).message);
      setStarted(false);
    }
    setBusy("");
  }

  async function submit(kind: AnswerKind) {
    stopSpeaking();
    setBusy("submit");
    setError("");
    try {
      show(await api("answer", JSON.stringify({ number, kind, answer })));
    } catch (caught) {
      setError((caught as Error).message);
    }
    setBusy("");
  }

  async function end() {
    if (!confirm("End the interview now? You'll get a report on what you've answered.")) return;
    stopSpeaking();
    setBusy("submit");
    try {
      show(await api("end"));
    } catch (caught) {
      setError((caught as Error).message);
    }
    setBusy("");
  }

  async function record() {
    stopSpeaking();
    setError("");
    setPlayback(null);
    const problem = await recorder.start();
    if (problem) setError(problem);
  }

  const banner = mock && <p className="banner">Test mode: questions, scores and transcripts are scripted. No AI is used.</p>;

  if (!started || !question) {
    return (
      <>
        {banner}
        <h1>Your interview</h1>
        <p>Up to 12 questions in 20 minutes. Each one is read aloud. Answer by voice or by typing, and fix the text before you submit.</p>
        <p className="muted">Turn your volume up. No scores are shown until the end.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" onClick={start} disabled={busy !== ""}>
            {busy === "start" ? "Preparing your first question…" : question ? "Resume interview" : "Start interview"}
          </button>
        </div>
      </>
    );
  }

  const locked = busy !== "" || recorder.recording;
  return (
    <>
      {banner}
      <p className="muted status">
        <span>Question {question.number} of up to {question.total}</span>
        <span aria-label="Time left">{left ? clock(left) : "Time is up: submit this last answer"}</span>
      </p>
      <h1 className="question">{question.question}</h1>
      <button type="button" className="secondary" onClick={() => speak(question.question)} disabled={recorder.recording}>
        🔊 Read question aloud
      </button>

      <div className="mic">
        {recorder.supported ? (
          <button type="button" className={recorder.recording ? "record on" : "record"} onClick={recorder.recording ? recorder.stop : record} disabled={busy !== ""}>
            {recorder.recording
              ? `■ Stop (${clock(recorder.seconds * 1000)} / ${clock(MAX_RECORD_SECONDS * 1000)})`
              : spoken ? "🎤 Re-record (replaces the text)" : "🎤 Tap to answer"}
          </button>
        ) : (
          <p className="muted">Voice isn't available in this browser. Please type your answer.</p>
        )}
        {busy === "transcribe" && <p role="status">Transcribing…</p>}
        {playback && (
          <div className="card">
            <p className="muted">Test mode: your recording ({playback.note}). Play it to check the mic.</p>
            <audio controls src={playback.url} />
          </div>
        )}
      </div>

      <label htmlFor="answer">{spoken ? "Transcript: fix any mistakes, then submit" : "Or type your answer"}</label>
      <textarea id="answer" rows={7} value={answer} disabled={locked} onChange={(e) => setAnswer(e.target.value)} />
      <p className={answer.length > MAX_CHARS ? "error" : "muted"}>{answer.length} / {MAX_CHARS}</p>

      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" onClick={() => submit(spoken ? "voice" : "typed")} disabled={locked || !answer.trim() || answer.length > MAX_CHARS}>
          {busy === "submit" ? "Thinking…" : "Submit answer"}
        </button>
        <button type="button" className="secondary" onClick={() => submit("skip")} disabled={locked}>Skip</button>
        <button type="button" className="secondary" onClick={() => submit("idk")} disabled={locked}>I don&apos;t know</button>
        <button type="button" className="danger" onClick={end} disabled={locked}>End interview</button>
      </div>
    </>
  );
}
