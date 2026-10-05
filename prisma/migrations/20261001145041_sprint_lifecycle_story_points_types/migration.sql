-- CreateEnum
CREATE TYPE "SprintStatus" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TaskType" ADD VALUE 'STORY';
ALTER TYPE "TaskType" ADD VALUE 'EPIC';
ALTER TYPE "TaskType" ADD VALUE 'IMPROVEMENT';

-- AlterTable
ALTER TABLE "Sprint" ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "status" "SprintStatus" NOT NULL DEFAULT 'PLANNED';

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "storyPoints" INTEGER;
