import { randomBytes } from "node:crypto";
import { QUESTION_SYSTEM, REPORT_SYSTEM, SCORE_SYSTEM, wrap } from "@/prompts/interview.v1";
import { isRepeat, MAX_QUESTIONS, nextStep, remainingMs, type ScoredTurn, type Step, type Topic } from "./engine";
import { UserError } from "./errors";
import { LlmRateLimitError, type completeJson } from "./llm";
import { buildPlan } from "./plan";
import type { Profile } from "./profile";
import { buildReport, type Report, type Resource } from "./report";
import { LEVELS, ROLES, START_DIFFICULTY, type Level, type Role } from "./roles";
import { questionSchema, reportSchema, scoreSchema, type Feedback } from "./schemas";

export const MAX_ANSWER_CHARS = 2000;

export type AnswerKind = "voice" | "typed" | "skip" | "idk";
export type EndReason = "completed" | "time" | "ended_early";

export type SessionRecord = {
  id: string;
  role: string;
  level: string;
  profile: Profile;
  plan: Topic[] | null;
  status: "REVIEW" | "READY" | "INTERVIEW" | "DONE";
  startedAt: Date | null;
  pausedMs: number;
  waitFrom: Date | null;
  waitUntil: Date | null;
  endReason: string | null;
};

export type Turn = {
  sessionId: string;
  number: number;
  topicIndex: number;
  topic: string;
  questionType: string;
  difficulty: number;
  question: string;
  expectedPoints: string[];
  answer: string | null;
  answerKind: AnswerKind | null;
  score: number | null;
  feedback: Feedback | null;
};

export type Store = {
  getSession(id: string): Promise<SessionRecord | null>;
  updateSession(id: string, patch: Partial<SessionRecord>): Promise<void>;
  getTurns(id: string): Promise<Turn[]>; // ordered by number
  /** Does nothing if that turn number already exists. */
  addTurn(turn: Turn): Promise<void>;
  updateTurn(id: string, number: number, patch: Partial<Turn>): Promise<void>;
  getReport(id: string): Promise<Report | null>;
  saveReport(id: string, report: Report): Promise<void>;
};

export type Deps = { store: Store; llm: typeof completeJson; now: () => Date };

/** What the browser is allowed to see during the interview: no scores, no expected points. */
export type InterviewState =
  | { status: "ready" }
  | { status: "done" }
  | { status: "question"; number: number; total: number; question: string; remainingMs: number; answer: string };

async function load({ store }: Deps, id: string) {
  const session = await store.getSession(id);
  if (!session) throw new UserError("This session no longer exists.", 404);
  return session;
}

export async function getState(deps: Deps, id: string): Promise<InterviewState> {
  const session = await load(deps, id);
  if (session.status === "DONE") return { status: "done" };
  const current = (await deps.store.getTurns(id)).at(-1);
  if (session.status !== "INTERVIEW" || !current || !session.startedAt) return { status: "ready" };
  return {
    status: "question",
    number: current.number,
    total: MAX_QUESTIONS,
    question: current.question,
    remainingMs: remainingMs(session.startedAt, session.pausedMs, deps.now()),
    answer: current.answer ?? "", // saved already if scoring failed, so nothing is retyped
  };
}

/** Runs model work without charging it to the interview timer, and remembers rate-limit waits. */
export async function offTheClock<T>(deps: Deps, id: string, work: () => Promise<T>): Promise<T> {
  const session = await load(deps, id);
  const started = deps.now();
  const waited = session.waitFrom
    ? Math.max(0, Math.min(started.getTime(), session.waitUntil?.getTime() ?? 0) - session.waitFrom.getTime())
    : 0;
  const addPause = async (extra: Partial<SessionRecord>) => {
    const fresh = await load(deps, id);
    if (!fresh.startedAt) return;
    await deps.store.updateSession(id, { pausedMs: fresh.pausedMs + waited + (deps.now().getTime() - started.getTime()), ...extra });
  };
  try {
    const result = await work();
    await addPause({ waitFrom: null, waitUntil: null });
    return result;
  } catch (error) {
    const now = deps.now();
    await addPause(
      error instanceof LlmRateLimitError
        ? { waitFrom: now, waitUntil: new Date(now.getTime() + error.retryAfterSeconds * 1000) }
        : { waitFrom: null, waitUntil: null },
    );
    throw error;
  }
}

const context = (session: SessionRecord) => ({
  role: ROLES[session.role as Role] ?? session.role,
  level: LEVELS[session.level as Level] ?? session.level,
});

const scored = (turns: Turn[]): ScoredTurn[] =>
  turns.map((t) => ({ topicIndex: t.topicIndex, score: t.score, missed: t.feedback?.missed ?? [] }));

async function newTurn(deps: Deps, session: SessionRecord, plan: Topic[], turns: Turn[], step: Step): Promise<Turn> {
  const topic = plan[step.topicIndex];
  const asked = turns.map((t) => t.question);
  const last = turns.at(-1);
  const input = {
    ...context(session),
    topic: topic.name,
    evidence: topic.evidence,
    difficulty: step.difficulty,
    questionType: step.questionType,
    lastAnswer: last?.topicIndex === step.topicIndex ? (last.answer ?? "") : "",
    gap: step.gap,
    asked,
  };
  const ask = () =>
    deps.llm({
      purpose: "question",
      tier: "fast",
      system: QUESTION_SYSTEM,
      user: wrap("interview", randomBytes(8).toString("hex"), input),
      schema: questionSchema,
      maxTokens: 1500,
      sessionId: session.id,
      input,
    });
  // Similar wording counts on the same topic; across topics only the identical question does.
  const sameTopic = turns.filter((t) => t.topicIndex === step.topicIndex).map((t) => t.question);
  const repeated = (q: string) => isRepeat(q, sameTopic) || isRepeat(q, asked, 1);
  let reply = await ask();
  if (repeated(reply.question)) reply = await ask();
  if (repeated(reply.question)) {
    reply = { ...reply, question: `Question ${turns.length + 1}: tell me something about ${topic.name} you haven't mentioned yet.` };
  }
  return {
    sessionId: session.id,
    number: turns.length + 1,
    topicIndex: step.topicIndex,
    topic: topic.name,
    questionType: step.questionType,
    difficulty: step.difficulty,
    question: reply.question,
    expectedPoints: reply.expected_points,
    answer: null,
    answerKind: null,
    score: null,
    feedback: null,
  };
}

export async function startInterview(deps: Deps, id: string): Promise<InterviewState> {
  const session = await load(deps, id);
  if (session.status === "REVIEW") throw new UserError("Please check your details first.", 409);
  if (session.status === "READY") {
    const plan = buildPlan(session.profile);
    const step = nextStep(plan, [], START_DIFFICULTY[session.level as Level]);
    if (!step) throw new UserError("Add at least one skill or project first.");
    const turn = await newTurn(deps, session, plan, [], step);
    // The clock starts only once there is a question to answer.
    await deps.store.addTurn(turn);
    await deps.store.updateSession(id, { status: "INTERVIEW", plan, startedAt: deps.now(), pausedMs: 0 });
  }
  return getState(deps, id);
}

const finish = (deps: Deps, id: string, endReason: EndReason) => deps.store.updateSession(id, { status: "DONE", endReason });

export async function submitAnswer(deps: Deps, id: string, number: number, kind: AnswerKind, text: string): Promise<InterviewState> {
  const answer = kind === "skip" ? "" : kind === "idk" ? "I don't know" : text.trim();
  if (answer.length > MAX_ANSWER_CHARS) throw new UserError(`Please keep your answer under ${MAX_ANSWER_CHARS} characters.`);
  if ((kind === "voice" || kind === "typed") && !answer) throw new UserError("Type or record an answer, or tap Skip.");

  const session = await load(deps, id);
  const turns = await deps.store.getTurns(id);
  const current = turns.at(-1);
  // A double tap or a stale tab gets the current state back.
  if (session.status !== "INTERVIEW" || !session.plan || !session.startedAt || !current || current.number !== number) {
    return getState(deps, id);
  }
  const timeUp = remainingMs(session.startedAt, session.pausedMs, deps.now()) === 0;

  await offTheClock(deps, id, async () => {
    if (current.score === null) {
      // Save first, so a failed model call loses nothing.
      Object.assign(current, { answer, answerKind: kind });
      await deps.store.updateTurn(id, number, { answer, answerKind: kind });

      let feedback: Feedback = { score: 1, covered: [], missed: current.expectedPoints, feedback: "", better_answer: "" };
      if (kind !== "skip" && kind !== "idk") {
        const input = {
          ...context(session),
          number,
          difficulty: current.difficulty,
          question: current.question,
          expectedPoints: current.expectedPoints,
          answer,
        };
        feedback = await deps.llm({
          purpose: "score",
          tier: "smart",
          system: SCORE_SYSTEM,
          user: wrap("turn", randomBytes(8).toString("hex"), input),
          schema: scoreSchema,
          maxTokens: 2000,
          sessionId: id,
          input,
        });
      }
      Object.assign(current, { score: feedback.score, feedback });
      await deps.store.updateTurn(id, number, { score: feedback.score, feedback });
    }

    const plan = session.plan!;
    const step = nextStep(plan, scored(turns), START_DIFFICULTY[session.level as Level]);
    if (timeUp || !step) return finish(deps, id, timeUp ? "time" : "completed");
    await deps.store.addTurn(await newTurn(deps, session, plan, turns, step));
  });
  return getState(deps, id);
}

export async function endInterview(deps: Deps, id: string): Promise<InterviewState> {
  const session = await load(deps, id);
  if (session.status === "INTERVIEW" && session.startedAt) {
    const timeUp = remainingMs(session.startedAt, session.pausedMs, deps.now()) === 0;
    await finish(deps, id, timeUp ? "time" : "ended_early");
  }
  return getState(deps, id);
}

export async function ensureReport(deps: Deps, id: string, resources: Resource[]): Promise<Report> {
  const session = await load(deps, id);
  if (session.status !== "DONE") throw new UserError("Finish the interview first.", 409);
  const existing = await deps.store.getReport(id);
  if (existing) return existing;

  const turns = (await deps.store.getTurns(id)).filter((t) => t.score !== null);
  let summary = null;
  if (turns.length) {
    // Compact on purpose: full answers would not fit the free-tier token limit.
    const input = {
      ...context(session),
      turns: turns.map((t) => ({
        number: t.number,
        topic: t.topic,
        score: t.score,
        skipped: t.answerKind === "skip" || t.answerKind === "idk",
        question: t.answerKind === "skip" || t.answerKind === "idk" ? t.question : undefined,
        covered: t.feedback?.covered,
        missed: t.feedback?.missed,
      })),
    };
    summary = await deps.llm({
      purpose: "report",
      tier: "smart",
      system: REPORT_SYSTEM,
      user: wrap("turns", randomBytes(8).toString("hex"), input),
      schema: reportSchema,
      maxTokens: 3000,
      sessionId: id,
      input,
    });
  }
  const report = buildReport(session.level, turns, summary, resources);
  await deps.store.saveReport(id, report);
  return report;
}

