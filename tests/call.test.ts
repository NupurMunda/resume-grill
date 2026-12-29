import { describe, expect, it, vi } from "vitest";
import { CallError, LINES, runCall, type Heard, type Ports } from "@/lib/call";
import { detectCommand } from "@/lib/commands";
import type { InterviewState } from "@/lib/interview";
import { newVad, vadStep } from "@/lib/vad";

const question = (number: number, answer = ""): InterviewState => ({
  status: "question", number, total: 12, question: `Q${number}?`, remainingMs: 600_000, answer,
});

const audio: Heard = { kind: "audio", audio: new Blob(["x"]) };

/** Fake phone: scripted things the candidate does, and everything the app says or does. */
function fake(heard: Heard[], transcripts: (string | Error)[], states: (InterviewState | Error)[]) {
  const log: string[] = [];
  const ports: Ports = {
    say: async (text) => void log.push(`say ${text}`),
    listen: async () => (log.push("listen"), heard.shift() ?? { kind: "stopped" }),
    transcribe: async () => {
      const next = transcripts.shift()!;
      if (next instanceof Error) throw next;
      return next;
    },
    submit: vi.fn(async (_n, kind, answer) => {
      log.push(`submit ${kind} ${answer}`.trim());
      const next = states.shift()!;
      if (next instanceof Error) throw next;
      return next;
    }),
    phase: () => {},
    notice: () => {},
    sleep: async () => {},
    now: () => 0,
    stopped: () => false,
  };
  return { ports, log };
}

describe("runCall", () => {
  it("speaks, listens, acknowledges neutrally and finishes", async () => {
    const { ports, log } = fake([audio, audio], ["I built it", "I measured it"], [question(2), { status: "done" }]);
    await expect(runCall(ports, question(1))).resolves.toBe("done");
    expect(log).toEqual([
      "say Q1?", "listen", "submit voice I built it", "say Okay, got it.",
      "say Q2?", "listen", "submit voice I measured it", "say Alright.",
      `say ${LINES.closing}`,
    ]);
  });

  it("handles repeat, skip and I don't know by voice", async () => {
    const { ports, log } = fake([audio, audio, audio], ["Can you repeat that?", "Skip this one.", "I don't know."], [question(2), { status: "done" }]);
    await runCall(ports, question(1));
    expect(log.slice(0, 6)).toEqual(["say Q1?", "listen", "say Q1?", "listen", "submit skip", `say ${LINES.skip}`]);
    expect(log).toContain("submit idk");
  });

  it("asks again when nothing is understood, and nudges after silence", async () => {
    const { ports, log } = fake([{ kind: "silent" }, audio, audio], ["", "an answer"], [{ status: "done" }]);
    await runCall(ports, question(1));
    expect(log).toContain(`say ${LINES.nudge}`);
    expect(log).toContain(`say ${LINES.again}`);
    expect(log).toContain("submit voice an answer");
  });

  it("waits out a short rate limit without asking the candidate to repeat", async () => {
    const limited = new CallError("busy", 5);
    const { ports, log } = fake([audio], [limited, "my answer"], [new CallError("busy", 5), { status: "done" }]);
    await expect(runCall(ports, question(1))).resolves.toBe("done");
    expect(log.filter((l) => l === "listen")).toHaveLength(1);
    expect(ports.submit).toHaveBeenCalledTimes(2);
  });

  it("pauses on a long limit, repeated silence, and stops when asked", async () => {
    const long = fake([audio], ["an answer"], [new CallError("limit", 3600)]);
    await expect(runCall(long.ports, question(1))).resolves.toBe("paused");
    const quiet = fake(Array(5).fill({ kind: "silent" }), [], []);
    await expect(runCall(quiet.ports, question(1))).resolves.toBe("paused");
    const gone = fake([{ kind: "stopped" }], [], []);
    await expect(runCall(gone.ports, question(1))).resolves.toBe("stopped");
    expect(gone.ports.submit).not.toHaveBeenCalled();
  });

  it("submits an answer saved before a pause instead of asking again", async () => {
    const { ports, log } = fake([], [], [{ status: "done" }]);
    await runCall(ports, question(3, "saved earlier"));
    expect(log[0]).toBe("submit voice saved earlier");
    expect(log.join()).not.toContain("Q3?");
  });

  it("sends typed words, including commands, when the mic is blocked", async () => {
    const { ports, log } = fake([{ kind: "typed", text: "skip" }, { kind: "typed", text: "I used a queue" }], [], [question(2), { status: "done" }]);
    await runCall(ports, question(1));
    expect(log).toContain("submit skip");
    expect(log).toContain("submit typed I used a queue");
  });
});

describe("detectCommand", () => {
  it.each([
    ["Repeat that.", "repeat"], ["Sorry, could you say that again?", "repeat"], ["Pardon?", "repeat"],
    ["skip", "skip"], ["Um, let's skip this question.", "skip"], ["Next question please", "skip"], ["Pass", "skip"],
    ["I don't know.", "idk"], ["I don’t know", "idk"], ["No idea, sorry", "idk"], ["I'm not sure", "idk"],
  ])("%s", (said, command) => expect(detectCommand(said)).toBe(command));

  it.each([
    "I don't know the exact figure but it was around forty percent",
    "We skip the cache for admin users",
    "I would repeat the request with backoff",
    "Not sure, maybe a queue",
    "",
  ])("treats as an answer: %s", (said) => expect(detectCommand(said)).toBeNull());
});

describe("silence detection", () => {
  /** Feeds 100 ms readings and returns when it stopped, in ms. */
  function run(parts: [ms: number, rms: number][], silentAfter = 15_000) {
    const state = newVad();
    for (const [ms, rms] of parts) {
      for (let t = 0; t < ms; t += 100) {
        const result = vadStep(state, rms, 100, silentAfter);
        if (result !== "continue") return { result, at: state.elapsedMs };
      }
    }
    return { result: "continue", at: state.elapsedMs };
  }

  it("ends the turn 3 seconds after speech stops", () => {
    expect(run([[1000, 0.003], [4000, 0.15], [6000, 0.003]])).toEqual({ result: "end", at: 8000 });
  });

  it("survives a pause shorter than 3 seconds", () => {
    expect(run([[2000, 0.15], [2500, 0.003], [2000, 0.15]]).result).toBe("continue");
  });

  it("works over steady background noise", () => {
    expect(run([[1000, 0.02], [3000, 0.2], [6000, 0.02]]).result).toBe("end");
  });

  it("reports silence, and ignores a short bump", () => {
    expect(run([[200, 0.3], [20_000, 0.003]])).toEqual({ result: "silent", at: 15_000 });
  });

  it("does not cut off long unbroken speech", () => {
    const talking: [number, number][] = Array.from({ length: 100 }, (_, i) => [300, i % 2 ? 0.2 : 0.06]);
    expect(run(talking).result).toBe("continue");
  });
});
