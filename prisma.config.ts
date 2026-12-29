import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  // `prisma generate` runs without a database, so don't require the variable here.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
