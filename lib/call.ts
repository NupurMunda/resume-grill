/** Runs the hands-free interview: speak, listen, understand, reply. Audio and network are passed in. */
import { detectCommand } from "./commands";
import type { AnswerKind, InterviewState } from "./interview";

export type Phase = "speaking" | "listening" | "thinking";
export type Heard = { kind: "audio"; audio: Blob } | { kind: "typed"; text: string } | { kind: "silent" } | { kind: "stopped" };
export type CallResult = "done" | "paused" | "stopped";

export class CallError extends Error {
  constructor(message: string, public retryAfterSeconds?: number) {
    super(message);
  }
}

export type Ports = {
  say(text: string): Promise<void>;
  listen(options: { silentAfterMs: number; maxMs: number }): Promise<Heard>;
  transcribe(audio: Blob): Promise<string>;
  submit(number: number, kind: AnswerKind, answer: string): Promise<InterviewState>;
  phase(phase: Phase): void;
  notice(text: string): void;
  sleep(ms: number): Promise<void>;
  now(): number;
  stopped(): boolean;
};

const MAX_ANSWER = 2000;
const LONGEST_TURN_MS = 120_000;
/** Longer limits are worth waiting out in the call; beyond this we pause it. */
const LONGEST_WAIT_S = 90;

// Neutral on purpose: nothing here may sound like praise or a score.
const ACKS = ["Okay, got it.", "Alright.", "Okay.", "Got it, thank you."];
export const LINES = {
  opening: "Let's begin.",
  skip: "Okay, let's move on.",
  idk: "No problem.",
  again: "Sorry, I didn't catch that. Could you say it again?",
  nudge: "Take your time. You can also say repeat that, or skip.",
  closing: "That's the end of the interview. Thank you.",
};

/** Is this one of the fixed lines the interviewer says (questions aside)? */
export const isAriaLine = (text: string) => [...ACKS, ...Object.values(LINES)].includes(text);

/** Retries a network step, waiting out rate limits. Returns undefined when the call should pause. */
async function persist<T>(ports: Ports, step: () => Promise<T>): Promise<T | undefined> {
  for (let attempt = 1; !ports.stopped(); attempt++) {
    try {
      const result = await step();
      ports.notice("");
      return result;
    } catch (error) {
      const wait = error instanceof CallError ? error.retryAfterSeconds : undefined;
      ports.notice((error as Error).message);
      if (wait ? wait > LONGEST_WAIT_S || attempt >= 3 : attempt >= 3) return undefined;
      await ports.sleep((wait ?? attempt * 2) * 1000);
    }
  }
}

export async function runCall(ports: Ports, first: InterviewState): Promise<CallResult> {
  let state = first;

  const speak = async (text: string) => {
    ports.phase("speaking");
    await ports.say(text);
  };

  while (state.status === "question") {
    const { number, question, remainingMs } = state;
    const askedAt = ports.now();
    const timeUp = () => ports.now() - askedAt >= remainingMs;
    let kind: AnswerKind | undefined;
    let answer = "";

    if (state.answer) {
      // Saved before a pause or refresh: don't ask for it again.
      kind = "voice";
      answer = state.answer;
    } else {
      await speak(question);
    }

    let silences = 0;
    let failures = 0;
    while (!kind) {
      if (ports.stopped()) return "stopped";
      ports.phase("listening");
      const heard = await ports.listen({
        silentAfterMs: silences ? 45_000 : 15_000,
        maxMs: Math.min(LONGEST_TURN_MS, Math.max(10_000, remainingMs - (ports.now() - askedAt))),
      });
      if (heard.kind === "stopped" || ports.stopped()) return "stopped";

      if (heard.kind === "silent") {
        if (timeUp()) kind = "skip";
        else if (++silences > 3) return "paused";
        else await speak(LINES.nudge);
        continue;
      }

      ports.phase("thinking");
      let text = "";
      if (heard.kind === "typed") {
        text = heard.text.trim();
      } else {
        try {
          text = (await ports.transcribe(heard.audio)).trim();
          ports.notice("");
        } catch (error) {
          const wait = error instanceof CallError ? error.retryAfterSeconds : undefined;
          if (wait) {
            const again = await persist(ports, () => ports.transcribe(heard.audio));
            if (again === undefined) return ports.stopped() ? "stopped" : "paused";
            text = again.trim();
          } else {
            ports.notice((error as Error).message);
          }
        }
      }

      if (!text) {
        if (timeUp()) kind = "skip";
        else if (++failures >= 3) return "paused";
        else await speak(LINES.again);
        continue;
      }

      const command = detectCommand(text);
      if (command === "repeat") {
        await speak(question);
      } else {
        kind = command ?? (heard.kind === "typed" ? "typed" : "voice");
        answer = command ? "" : text.slice(0, MAX_ANSWER);
      }
    }

    // Score and fetch the next question while the acknowledgement is spoken, to hide the wait.
    const chosen = kind;
    const reply = persist(ports, () => ports.submit(number, chosen, answer));
    await speak(chosen === "skip" ? LINES.skip : chosen === "idk" ? LINES.idk : ACKS[(number - 1) % ACKS.length]);
    ports.phase("thinking");
    const next = await reply;
    if (ports.stopped()) return "stopped";
    if (!next) return "paused";
    state = next;
  }

  if (ports.stopped()) return "stopped";
  await speak(LINES.closing);
  return "done";
}
