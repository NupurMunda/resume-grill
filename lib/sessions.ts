import { randomBytes } from "node:crypto";
import { db } from "./db";

const RETENTION_DAYS = 7;

export const newSessionId = () => randomBytes(24).toString("base64url");
export const expiryFrom = (now: Date) => new Date(now.getTime() + RETENTION_DAYS * 24 * 60 * 60 * 1000);

export async function findSession(id: string) {
  return db().session.findFirst({ where: { id, expiresAt: { gt: new Date() } } });
}

/** Deletes sessions and cuts the link from their token counts. */
async function removeSessions(ids: string[]) {
  if (ids.length === 0) return;
  await db().$transaction([
    db().llmLog.updateMany({ where: { sessionId: { in: ids } }, data: { sessionId: null } }),
    db().session.deleteMany({ where: { id: { in: ids } } }),
  ]);
}

export const deleteSession = (id: string) => removeSessions([id]);

export async function deleteExpiredSessions() {
  const expired = await db().session.findMany({ where: { expiresAt: { lte: new Date() } }, select: { id: true } });
  await removeSessions(expired.map((s) => s.id));
}
