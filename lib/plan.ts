import { MAX_PER_TOPIC, MAX_QUESTIONS, type QuestionType, type Topic } from "./engine";
import type { Profile } from "./profile";

const hasNumber = (text: string) => /\d/.test(text);

type Candidate = Omit<Topic, "types"> & { weight: number; claim: boolean };

/** Picks 4-5 topics (SPEC section 6): two projects or jobs, then skills, preferring measurable claims. */
export function buildPlan(profile: Profile): Topic[] {
  const work: Candidate[] = [
    ...profile.projects.map((p) => ({
      name: p.name,
      kind: "project" as const,
      evidence: [p.summary, p.tech.join(", "), ...p.claims].filter(Boolean).join(". "),
      claim: p.claims.some(hasNumber),
      weight: p.claims.filter(hasNumber).length,
    })),
    ...profile.experience.map((e) => ({
      name: e.role,
      kind: "project" as const,
      evidence: e.highlights.join(". "),
      claim: e.highlights.some(hasNumber),
      weight: e.highlights.filter(hasNumber).length,
    })),
  ];
  const skills: Candidate[] = profile.skills.map((s) => ({
    name: s.name,
    kind: "skill",
    evidence: s.evidence,
    claim: false,
    weight: (s.evidence ? 1 : 0) + (hasNumber(s.evidence) ? 1 : 0),
  }));
  // Array sort is stable, so ties keep resume order.
  work.sort((a, b) => b.weight - a.weight);
  skills.sort((a, b) => b.weight - a.weight);

  const chosen = [...work.slice(0, 2), ...skills.slice(0, 3)];
  chosen.push(...[...work.slice(2), ...skills.slice(3)].slice(0, Math.max(0, 4 - chosen.length)));

  // Share the 12 questions so that every topic gets asked about.
  return chosen.map((topic, i) => {
    const share = Math.floor(MAX_QUESTIONS / chosen.length) + (i < MAX_QUESTIONS % chosen.length ? 1 : 0);
    const types: QuestionType[] =
      topic.kind === "skill" ? ["concept", "applied", "tradeoff"] : topic.claim ? ["built", "claim", "broke"] : ["built", "why", "change"];
    return { name: topic.name, kind: topic.kind, evidence: topic.evidence, types: types.slice(0, Math.min(MAX_PER_TOPIC, share)) };
  });
}
