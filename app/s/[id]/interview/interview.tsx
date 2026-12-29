"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Mic, micSupported, Speaker, type Spoken } from "@/app/audio";
import { Avatar, Identity } from "@/app/interviewer";
import { CallError, LINES, runCall, type Heard, type Phase, type Ports } from "@/lib/call";
import type { InterviewState } from "@/lib/interview";
import Waveform from "./waveform";

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const LABELS: Record<Phase, string> = { speaking: "Speaking", listening: "Listening", thinking: "Thinking" };
const PRETEND = ["(a normal answer)", "repeat that", "skip", "I don't know"];

type Props = { id: string; initial: InterviewState; mock: boolean; allowTools: boolean };

export default function Interview({ id, initial, mock, allowTools }: Props) {
  const router = useRouter();
  const [live, setLive] = useState(false);
  const [phase, setPhase] = useState<Phase>("thinking");
  const [left, setLeft] = useState(initial.status === "question" ? initial.remainingMs : 20 * 60_000);
  const [captions, setCaptions] = useState(false);
  const [caption, setCaption] = useState("");
  const [notice, setNotice] = useState("");
  const [typing, setTyping] = useState(false); // only when the mic is blocked
  const [draft, setDraft] = useState("");
  const [recording, setRecording] = useState<{ url: string; note: string } | null>(null);

  const [tools, setTools] = useState(false); // testing aids, only with ?tools=1 and never in production
  const [voiceUsed, setVoiceUsed] = useState("");
  const speaker = useRef<Speaker | null>(null);
  const clips = useRef(new Map<string, Spoken>()); // fixed lines, fetched once
  const noAzure = useRef(false);
  const forceBrowser = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  const level = useRef(0);
  const lastWord = useRef(0);
  const mic = useRef<Mic | null>(null);
  const stopped = useRef(false);
  const typed = useRef<((heard: Heard) => void) | null>(null);
  const pretend = useRef(PRETEND[0]);
  const wakeLock = useRef<{ release(): Promise<void> } | null>(null);

  function hangUp() {
    stopped.current = true;
    speaker.current?.stop();
    mic.current?.stop();
    typed.current?.({ kind: "stopped" });
    wakeLock.current?.release().catch(() => {});
  }
  useEffect(() => hangUp, []);
  useEffect(() => setTools(allowTools && new URLSearchParams(location.search).has("tools")), [allowTools]);

  // The clock stops while we are thinking; the server keeps the real count.
  useEffect(() => {
    if (!live || phase === "thinking") return;
    const timer = setInterval(() => setLeft((ms) => Math.max(0, ms - 1000)), 1000);
    return () => clearInterval(timer);
  }, [live, phase]);

  async function api(path: string, body?: BodyInit) {
    const response = await fetch(`/api/sessions/${id}/${path}`, { method: "POST", body }).catch(() => {
      throw new CallError("No connection. Retrying…");
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new CallError(data.error || "Something went wrong.", data.retryAfterSeconds);
    return data;
  }

  /** Azure speech from our server, or null to use the browser voice. */
  async function azure(text: string): Promise<Spoken | null> {
    if (forceBrowser.current || noAzure.current) return null;
    const cached = clips.current.get(text);
    if (cached) return cached;
    const response = await fetch(`/api/sessions/${id}/speak`, {
      method: "POST",
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(7000),
    });
    if (response.status === 503) noAzure.current = true; // not set up on this server
    if (!response.ok) return null;
    const speech = { audio: await response.blob(), voice: response.headers.get("X-Voice") ?? "" };
    if (Object.values(LINES).includes(text)) clips.current.set(text, speech);
    return speech;
  }

  async function sayAloud(text: string) {
    const used = await speaker.current!.say(text, () => azure(text), () => (lastWord.current = performance.now()));
    if (used) setVoiceUsed(used);
    return used !== null;
  }

  const ports = (useTyping: boolean): Ports => ({
    say: async (text) => {
      setCaption(text);
      if (!(await sayAloud(text))) {
        setCaptions(true); // otherwise there would be no way to get the question
        setNotice("This browser can't play the voice, so captions are on.");
      }
    },
    listen: (options) =>
      useTyping
        ? new Promise<Heard>((resolve) => (typed.current = resolve))
        : mic.current!.listen(options, (value) => {
            level.current = value;
            stage.current?.style.setProperty("--level", String(value));
          }),
    transcribe: async (audio) => {
      const form = new FormData();
      form.set("audio", audio, "answer");
      const data = await api("transcribe", form);
      if (!mock) return data.text;
      setRecording({ url: URL.createObjectURL(audio), note: `${data.received.type}, ${Math.ceil(data.received.bytes / 1024)} KB` });
      const words = pretend.current;
      pretend.current = PRETEND[0];
      return words === PRETEND[0] ? data.text : words;
    },
    submit: async (number, kind, answer) => {
      const next: InterviewState = await api("answer", JSON.stringify({ number, kind, answer }));
      if (next.status === "question") setLeft(next.remainingMs);
      return next;
    },
    phase: setPhase,
    notice: setNotice,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    stopped: () => stopped.current,
  });

  async function start() {
    stopped.current = false;
    setLive(true);
    setNotice("");
    setPhase("speaking");
    speaker.current ??= new Speaker();
    speaker.current.unlock(); // inside the tap, which is what lets phones play audio
    const opening = sayAloud(LINES.opening);
    mic.current ??= micSupported() ? new Mic() : null;
    const allowed = mic.current ? await mic.current.unlock() : false;
    setTyping(!allowed);
    if (!allowed) setNotice("Your microphone is blocked, so type your answers. You can type skip or repeat that.");
    navigator.wakeLock?.request("screen").then((lock) => (wakeLock.current = lock)).catch(() => {});

    try {
      await opening;
      setPhase("thinking");
      const state: InterviewState = await api("interview");
      if (state.status === "question") setLeft(state.remainingMs);
      const result = await runCall(ports(!allowed), state);
      if (result === "done") return router.push(`/s/${id}/report`);
      if (result === "paused") setNotice((n) => n || "The call is paused. Tap to carry on.");
    } catch (error) {
      setNotice((error as Error).message);
    }
    if (!stopped.current) setLive(false);
  }

  async function endCall() {
    if (!confirm("End the interview now? You'll get a report on what you've answered.")) return;
    hangUp();
    try {
      await api("end");
      router.push(`/s/${id}/report`);
    } catch (error) {
      setNotice((error as Error).message);
      setLive(false);
    }
  }

  function sendTyped(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || phase !== "listening") return;
    typed.current?.({ kind: "typed", text: draft });
    setDraft("");
  }

  const started = initial.status === "question";
  const state = live ? phase : "idle";

  return (
    <div className="call">
      <header className="topbar">
        <span>Resume round</span>
        <span aria-label="Time left" className="timer">{clock(left)}</span>
      </header>

      <div ref={stage} className="stage" data-state={state}>
        <Avatar />
        <Identity />
        {live ? <Waveform phase={phase} mic={level} lastWord={lastWord} voice={speaker} /> : <div className="wave" />}
        <p key={state} className="state" role="status">{live ? LABELS[phase] : started ? "Paused" : ""}</p>
        {captions && caption && live && <p key={caption} className="caption">{caption}</p>}
        {notice && <p className="notice" role="alert">{notice}</p>}
      </div>

      <footer className="dock">
        {!live && (
          <button type="button" className="start" onClick={start}>
            {started ? "Resume interview" : "Start interview"}
          </button>
        )}
        {!live && !started && <p className="hint">About 20 minutes. Answer out loud.</p>}
        {live && typing && (
          <form onSubmit={sendTyped} className="typed">
            <textarea rows={2} maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Your answer" placeholder="Type your answer" />
            <button type="submit" disabled={phase !== "listening" || !draft.trim()}>Send</button>
          </form>
        )}
        {(live || started) && (
          <div className="controls">
            <button type="button" className="round" aria-pressed={captions} aria-label={`Captions ${captions ? "on" : "off"}`} onClick={() => setCaptions((c) => !c)}>
              <Icon d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM10.5 10.2a2.3 2.3 0 1 0 0 3.6M17 10.2a2.3 2.3 0 1 0 0 3.6" />
            </button>
            <button type="button" className="round end" aria-label="End call" onClick={endCall}>
              <Icon d="M7.5 4.5 10 9l-2 1.6a12 12 0 0 0 5.4 5.4L15 14l4.5 2.5-.8 3a2 2 0 0 1-2.1 1.4C10 20.200 3.800 14 3.100 7.400a2 2 0 0 1 1.400-2.100zM20 4 4 20" />
            </button>
            <button type="button" className="round" aria-label="I'm done" disabled={phase !== "listening" || !live || typing} onClick={() => mic.current?.done()}>
              <Icon d="m5 12.5 4.5 4.5L19 7.5" />
            </button>
          </div>
        )}
        {tools && (
          <details className="tools">
            <summary>Tools</summary>
            <p>Voice: {voiceUsed || "nothing spoken yet"}</p>
            <label className="check">
              <input type="checkbox" onChange={(e) => (forceBrowser.current = e.target.checked)} />
              Use the browser voice (to check the fallback)
            </label>
            {mock && (
              <label>
                Pretend my next words were
                <select onChange={(e) => (pretend.current = e.target.value)}>
                  {PRETEND.map((p) => <option key={p}>{p}</option>)}
                </select>
              </label>
            )}
            {recording && (
              <>
                <p>Your last recording ({recording.note}):</p>
                <audio controls src={recording.url} />
              </>
            )}
          </details>
        )}
      </footer>
    </div>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
