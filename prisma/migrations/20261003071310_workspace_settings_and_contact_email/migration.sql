-- AlterTable
ALTER TABLE "User" ADD COLUMN     "contactEmail" TEXT;

-- CreateTable
CREATE TABLE "WorkspaceSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "reminderLeadDays" INTEGER NOT NULL DEFAULT 2,
    "remindDevSubmission" BOOLEAN NOT NULL DEFAULT true,
    "remindQaHandover" BOOLEAN NOT NULL DEFAULT true,
    "remindSprintEnd" BOOLEAN NOT NULL DEFAULT true,
    "remindTicketDue" BOOLEAN NOT NULL DEFAULT false,
    "notifyInApp" BOOLEAN NOT NULL DEFAULT true,
    "notifyEmail" BOOLEAN NOT NULL DEFAULT false,
    "calendarDefault" TEXT NOT NULL DEFAULT 'AD',
    "weekStartsOn" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceSettings_pkey" PRIMARY KEY ("id")
);
