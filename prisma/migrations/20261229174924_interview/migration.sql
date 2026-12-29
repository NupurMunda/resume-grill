-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SessionStatus" ADD VALUE 'INTERVIEW';
ALTER TYPE "SessionStatus" ADD VALUE 'DONE';

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "endReason" TEXT,
ADD COLUMN     "pausedMs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "startedAt" TIMESTAMP(3),
ADD COLUMN     "waitFrom" TIMESTAMP(3),
ADD COLUMN     "waitUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Turn" (
    "sessionId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "topicIndex" INTEGER NOT NULL,
    "topic" TEXT NOT NULL,
    "questionType" TEXT NOT NULL,
    "difficulty" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "expectedPoints" JSONB NOT NULL,
    "answer" TEXT,
    "answerKind" TEXT,
    "score" INTEGER,
    "feedbackJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Turn_pkey" PRIMARY KEY ("sessionId","number")
);

-- CreateTable
CREATE TABLE "Report" (
    "sessionId" TEXT NOT NULL,
    "json" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("sessionId")
);

-- AddForeignKey
ALTER TABLE "Turn" ADD CONSTRAINT "Turn_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;
