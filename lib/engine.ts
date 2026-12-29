/** Adaptive interview rules (SPEC section 7). Pure functions: no model, no database. */

export const MAX_QUESTIONS = 12;
export const MAX_PER_TOPIC = 3;
export const INTERVIEW_MS = 20 * 60 * 1000;

export type QuestionType = "concept" | "applied" | "tradeoff" | "built" | "why" | "claim" | "broke" | "change";

export type Topic = {
  name: string;
  kind: "skill" | "project";
  evidence: string;
  types: QuestionType[]; // one per question, at most MAX_PER_TOPIC
};

export type ScoredTurn = { topicIndex: number; score: number | null; missed: string[] };

export type Step = { topicIndex: number; difficulty: number; questionType: QuestionType; gap: string };

export function nextDifficulty(current: number, score: number): number {
  const change = score >= 4 ? 1 : score <= 2 ? -1 : 0;
  return Math.min(5, Math.max(1, current + change));
}

export const difficultyAfter = (start: number, turns: ScoredTurn[]) =>
  turns.reduce((level, turn) => (turn.score === null ? level : nextDifficulty(level, turn.score)), start);

const isLow = (turn: ScoredTurn | undefined) => turn?.score != null && turn.score <= 2;

/** The next question to ask, or null when the interview is over. */
export function nextStep(topics: Topic[], turns: ScoredTurn[], startDifficulty: number): Step | null {
  if (turns.length >= MAX_QUESTIONS || topics.length === 0) return null;
  const difficulty = difficultyAfter(startDifficulty, turns);
  const last = turns.at(-1);
  if (!last) return { topicIndex: 0, difficulty, questionType: topics[0].types[0], gap: "" };

  const onTopic = turns.filter((t) => t.topicIndex === last.topicIndex);
  const twoLows = onTopic.length >= 2 && isLow(onTopic.at(-1)) && isLow(onTopic.at(-2));
  const limit = Math.min(MAX_PER_TOPIC, topics[last.topicIndex].types.length);
  const move = twoLows || onTopic.length >= limit;

  const topicIndex = move ? last.topicIndex + 1 : last.topicIndex;
  if (topicIndex >= topics.length) return null;
  return {
    topicIndex,
    difficulty,
    questionType: topics[topicIndex].types[move ? 0 : onTopic.length],
    gap: !move && last.score === 3 ? last.missed.join("; ") : "",
  };
}

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? []);

/** True when a question shares at least `threshold` of its wording with one already asked. */
export function isRepeat(question: string, asked: string[], threshold = 0.8): boolean {
  const a = words(question);
  return asked.some((other) => {
    const b = words(other);
    const shared = [...a].filter((w) => b.has(w)).length;
    return shared / (a.size + b.size - shared || 1) >= threshold;
  });
}

export const remainingMs = (startedAt: Date, pausedMs: number, now: Date) =>
  Math.max(0, INTERVIEW_MS - (now.getTime() - startedAt.getTime() - pausedMs));
