import type { z } from "zod";
import type { Turn } from "./interview";
import type { reportSchema } from "./schemas";

export type Resource = { skill: string; level: string; title: string; url: string };

export type Report = {
  overall: number | null;
  topics: { name: string; score: number; resources: Resource[]; search: string }[];
  strengths: string[];
  gaps: string[];
  questions: { number: number; question: string; answer: string; missed: string[]; better: string; score: number }[];
  redFlags: { topic: string; question: string }[];
  plan: { day: number; tasks: string[] }[];
};

const average = (values: number[]) => Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;

/** Numbers, red flags and links are worked out here, never by the model. */
export function buildReport(
  level: string,
  turns: Turn[],
  summary: z.infer<typeof reportSchema> | null,
  resources: Resource[],
): Report {
  const skipped = new Map(summary?.skipped_answers.map((s) => [s.number, s.better_answer]));
  const names = [...new Set(turns.map((t) => t.topic))];
  return {
    overall: turns.length ? average(turns.map((t) => t.score!)) : null,
    topics: names.map((name) => ({
      name,
      score: average(turns.filter((t) => t.topic === name).map((t) => t.score!)),
      resources: resources.filter(
        (r) => r.skill.toLowerCase() === name.toLowerCase() && r.level.toLowerCase() === level.toLowerCase(),
      ),
      search: `${name} interview questions`,
    })),
    strengths: summary?.strengths.slice(0, 3) ?? [],
    gaps: summary?.gaps.slice(0, 3) ?? [],
    questions: turns.map((t) => ({
      number: t.number,
      question: t.question,
      answer: t.answerKind === "skip" ? "(skipped)" : (t.answer ?? ""), // as transcribed or typed
      missed: t.feedback?.missed ?? [],
      better: skipped.get(t.number) ?? t.feedback?.better_answer ?? "",
      score: t.score!,
    })),
    redFlags: turns.filter((t) => t.questionType === "claim" && t.score! <= 2).map((t) => ({ topic: t.topic, question: t.question })),
    plan: summary?.plan.slice(0, 3) ?? [],
  };
}
