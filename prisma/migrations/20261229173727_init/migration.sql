-- CreateEnum
CREATE TYPE "Level" AS ENUM ('STUDENT', 'SDE1', 'SDE2');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('REVIEW', 'READY');

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "level" "Level" NOT NULL,
    "profileJson" JSONB NOT NULL,
    "plan" JSONB,
    "status" "SessionStatus" NOT NULL DEFAULT 'REVIEW',
    "retainConsent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LlmLog" (
    "id" SERIAL NOT NULL,
    "sessionId" TEXT,
    "purpose" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "latencyMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LlmLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "LlmLog_sessionId_idx" ON "LlmLog"("sessionId");
