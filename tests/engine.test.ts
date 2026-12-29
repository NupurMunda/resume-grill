import { describe, expect, it } from "vitest";
import { difficultyAfter, isRepeat, nextDifficulty, nextStep, remainingMs, type ScoredTurn, type Topic } from "@/lib/engine";
import { buildPlan } from "@/lib/plan";
import { START_DIFFICULTY } from "@/lib/roles";

const topic = (name: string): Topic => ({ name, kind: "skill", evidence: "", types: ["concept", "applied", "tradeoff"] });
const topics = [topic("A"), topic("B")];
const turn = (topicIndex: number, score: number, missed: string[] = []): ScoredTurn => ({ topicIndex, score, missed });

describe("difficulty", () => {
  it.each([[3, 5, 4], [3, 4, 4], [3, 3, 3], [3, 2, 2], [3, 1, 2], [5, 5, 5], [1, 1, 1]])("from %i after a %i goes to %i", (from, score, to) => {
    expect(nextDifficulty(from, score)).toBe(to);
  });

  it("starts by level and carries across topics", () => {
    expect([START_DIFFICULTY.STUDENT, START_DIFFICULTY.INTERN, START_DIFFICULTY.L1, START_DIFFICULTY.L2]).toEqual([1, 1, 2, 3]);
    expect(difficultyAfter(2, [turn(0, 5), turn(0, 4), turn(0, 3), turn(1, 1)])).toBe(3);
  });
});

describe("nextStep", () => {
  it("starts with the first topic", () => {
    expect(nextStep(topics, [], 2)).toEqual({ topicIndex: 0, difficulty: 2, questionType: "concept", gap: "" });
  });

  it("follows up on the gap after a 3", () => {
    expect(nextStep(topics, [turn(0, 3, ["x", "y"])], 2)).toMatchObject({ topicIndex: 0, difficulty: 2, questionType: "applied", gap: "x; y" });
  });

  it("moves on after three questions", () => {
    expect(nextStep(topics, [turn(0, 4), turn(0, 4), turn(0, 4)], 2)).toMatchObject({ topicIndex: 1, difficulty: 5, questionType: "concept", gap: "" });
  });

  it("moves on after two low scores in a row, but not two apart", () => {
    expect(nextStep(topics, [turn(0, 2), turn(0, 1)], 3)).toMatchObject({ topicIndex: 1 });
    expect(nextStep(topics, [turn(0, 2), turn(0, 4)], 3)).toMatchObject({ topicIndex: 0 });
  });

  it("ends when topics or questions run out", () => {
    expect(nextStep([topic("A")], [turn(0, 4), turn(0, 4), turn(0, 4)], 2)).toBeNull();
    expect(nextStep(topics, Array(12).fill(turn(0, 4)), 2)).toBeNull();
    expect(nextStep([], [], 2)).toBeNull();
  });
});

describe("repeats and timer", () => {
  it("spots near-identical questions", () => {
    expect(isRepeat("How does Kafka work?", ["how does kafka work"])).toBe(true);
    expect(isRepeat("How does Kafka handle rebalancing?", ["How did you use Redis?"])).toBe(false);
  });

  it("does not count paused time", () => {
    const start = new Date(0);
    expect(remainingMs(start, 60_000, new Date(5 * 60_000))).toBe(16 * 60_000);
    expect(remainingMs(start, 0, new Date(30 * 60_000))).toBe(0);
  });
});

describe("buildPlan", () => {
  const skill = (name: string) => ({ name, evidence: "" });
  const project = (name: string, claims: string[] = []) => ({ name, summary: "s", tech: [], claims });

  it("picks two projects and three skills, claims first, and shares out 12 questions", () => {
    const plan = buildPlan({
      skills: ["a", "b", "c", "d"].map(skill),
      projects: [project("plain"), project("measured", ["cut 40%"]), project("third")],
      experience: [],
    });
    expect(plan.map((t) => t.name)).toEqual(["measured", "plain", "a", "b", "c"]);
    expect(plan[0].types).toEqual(["built", "claim", "broke"]);
    expect(plan.map((t) => t.types.length)).toEqual([3, 3, 2, 2, 2]);
  });

  it("copes with a thin resume", () => {
    expect(buildPlan({ skills: [skill("a")], projects: [], experience: [] })).toHaveLength(1);
    expect(buildPlan({ skills: ["a", "b", "c", "d", "e"].map(skill), projects: [], experience: [] })).toHaveLength(4);
  });
});
