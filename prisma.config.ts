import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  // Migrations need a direct connection, which Neon on Vercel provides separately from the pooled one.
  // `prisma generate` runs without a database, so don't require either variable here.
  datasource: { url: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "" },
});
