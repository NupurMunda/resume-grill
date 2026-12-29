import { db } from "./db";
import { completeJson } from "./llm";
import type { Deps, Store, Turn } from "./interview";

const toTurn = ({ feedbackJson, createdAt: _, ...row }: any): Turn => ({ ...row, feedback: feedbackJson });
const fromTurn = ({ feedback, ...turn }: Partial<Turn>): any => (feedback ? { ...turn, feedbackJson: feedback } : turn);

const prismaStore: Store = {
  async getSession(id) {
    const row = await db().session.findFirst({ where: { id, expiresAt: { gt: new Date() } } });
    return row && ({ ...row, profile: row.profileJson } as any);
  },
  async updateSession(id, { profile: _, plan, ...patch }) {
    await db().session.update({ where: { id }, data: { ...patch, ...(plan ? { plan } : {}) } as any });
  },
  async getTurns(sessionId) {
    return (await db().turn.findMany({ where: { sessionId }, orderBy: { number: "asc" } })).map(toTurn);
  },
  async addTurn(turn) {
    const { feedback: _, ...data } = turn;
    await db().turn.createMany({ data: [data as any], skipDuplicates: true });
  },
  async updateTurn(sessionId, number, patch) {
    await db().turn.update({ where: { sessionId_number: { sessionId, number } }, data: fromTurn(patch) });
  },
  async getReport(sessionId) {
    return ((await db().report.findUnique({ where: { sessionId } }))?.json ?? null) as any;
  },
  async saveReport(sessionId, report) {
    await db().report.upsert({ where: { sessionId }, create: { sessionId, json: report as any }, update: {} });
  },
};

export const deps: Deps = { store: prismaStore, llm: completeJson, now: () => new Date() };
