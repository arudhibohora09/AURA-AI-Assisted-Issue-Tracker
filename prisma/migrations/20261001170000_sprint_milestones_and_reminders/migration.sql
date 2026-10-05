-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'REMINDER';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "dedupeKey" TEXT;

-- AlterTable
ALTER TABLE "Sprint" ADD COLUMN     "devSubmissionDate" TIMESTAMP(3),
ADD COLUMN     "qaHandoverDate" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "reminderLeadDays" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");
