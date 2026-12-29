import type { Deps, SessionRecord, Store, Turn } from "@/lib/interview";
import type { Report } from "@/lib/report";

export function memoryStore(session: SessionRecord): Store & { turns: Turn[]; session: SessionRecord } {
  const turns: Turn[] = [];
  let report: Report | null = null;
  return {
    turns,
    session,
    getSession: async () => structuredClone(session),
    updateSession: async (_, patch) => void Object.assign(session, patch),
    getTurns: async () => structuredClone(turns),
    addTurn: async (turn) => void (turns.some((t) => t.number === turn.number) || turns.push(structuredClone(turn))),
    updateTurn: async (_, number, patch) => void Object.assign(turns[number - 1], patch),
    getReport: async () => report,
    saveReport: async (_, r) => void (report = r),
  };
}

export const newSession = (patch: Partial<SessionRecord> = {}): SessionRecord => ({
  id: "s",
  role: "AI_ENGINEER",
  level: "L1",
  profile: {
    skills: [{ name: "Kafka", evidence: "used in pipeline" }, { name: "Redis", evidence: "" }],
    projects: [{ name: "Order pipeline", summary: "orders", tech: ["Kafka"], claims: ["cut latency 40%"] }],
    experience: [{ role: "Intern", duration: "3 months", highlights: ["Built an API"] }],
  },
  plan: null,
  status: "READY",
  startedAt: null,
  pausedMs: 0,
  waitFrom: null,
  waitUntil: null,
  endReason: null,
  ...patch,
});

export function testDeps(store: Store, llm: Deps["llm"]) {
  const clock = { time: 0 };
  return { clock, deps: { store, llm, now: () => new Date(clock.time) } satisfies Deps };
}
