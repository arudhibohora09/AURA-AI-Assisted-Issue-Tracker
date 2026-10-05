-- CreateEnum
CREATE TYPE "ProjectRole" AS ENUM ('LEAD', 'QA', 'DEVELOPER');

-- CreateEnum
CREATE TYPE "AttachmentKind" AS ENUM ('IMAGE', 'FILE', 'VOICE');

-- CreateTable
CREATE TABLE "ProjectMember" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "ProjectRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageAttachment" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "storagePath" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectMember_projectId_userId_key" ON "ProjectMember"("projectId", "userId");

-- AddForeignKey
ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageAttachment" ADD CONSTRAINT "MessageAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "ProjectMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: seed each project's roster from its existing task assignees,
-- mapping each user's global role to a project role (ADMIN/PROJECT_MANAGER -> LEAD).
INSERT INTO "ProjectMember" (id, "projectId", "userId", role, "createdAt")
SELECT gen_random_uuid()::text, ta."projectId", ta."userId",
  CASE u.role WHEN 'ADMIN' THEN 'LEAD' WHEN 'PROJECT_MANAGER' THEN 'LEAD'
              WHEN 'QA' THEN 'QA' ELSE 'DEVELOPER' END::"ProjectRole",
  now()
FROM (SELECT DISTINCT t."projectId", ta."userId" FROM "TaskAssignee" ta JOIN "Task" t ON t.id = ta."taskId") ta
JOIN "User" u ON u.id = ta."userId"
ON CONFLICT ("projectId", "userId") DO NOTHING;
