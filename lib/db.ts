import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

const globalForDb = globalThis as unknown as { db?: PrismaClient };

export function db(): PrismaClient {
  globalForDb.db ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  return globalForDb.db;
}
