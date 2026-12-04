-- CreateEnum
CREATE TYPE "ConcernStatus" AS ENUM ('NEW', 'FORWARDED', 'RESOLVED', 'DECLINED');

-- CreateTable
CREATE TABLE "ClientConcern" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "clientUserId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" "TaskPriority" NOT NULL DEFAULT 'NORMAL',
    "status" "ConcernStatus" NOT NULL DEFAULT 'NEW',
    "taskId" TEXT,
    "forwardedById" TEXT,
    "forwardedAt" TIMESTAMP(3),
    "resolution" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientConcern_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientConcernAttachment" (
    "id" TEXT NOT NULL,
    "concernId" TEXT NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "storagePath" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "caption" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientConcernAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientConcern_taskId_key" ON "ClientConcern"("taskId");

-- CreateIndex
CREATE INDEX "ClientConcern_projectId_status_idx" ON "ClientConcern"("projectId", "status");

-- CreateIndex
CREATE INDEX "ClientConcern_clientUserId_createdAt_idx" ON "ClientConcern"("clientUserId", "createdAt");

-- AddForeignKey
ALTER TABLE "ClientConcern" ADD CONSTRAINT "ClientConcern_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientConcern" ADD CONSTRAINT "ClientConcern_clientUserId_fkey" FOREIGN KEY ("clientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientConcern" ADD CONSTRAINT "ClientConcern_forwardedById_fkey" FOREIGN KEY ("forwardedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientConcern" ADD CONSTRAINT "ClientConcern_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientConcernAttachment" ADD CONSTRAINT "ClientConcernAttachment_concernId_fkey" FOREIGN KEY ("concernId") REFERENCES "ClientConcern"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Concerns clients already raised are tickets developers have: keep them, recorded as forwarded.
INSERT INTO "ClientConcern" ("id", "projectId", "clientUserId", "subject", "description", "priority", "status", "taskId", "forwardedAt", "createdAt", "updatedAt")
SELECT 'cc_' || t."id", t."projectId", t."createdById", t."name", t."description", t."priority",
       CASE WHEN t."status" = 'COMPLETED' THEN 'RESOLVED'::"ConcernStatus" ELSE 'FORWARDED'::"ConcernStatus" END,
       t."id", t."createdAt", t."createdAt", t."updatedAt"
FROM "Task" t
JOIN "User" u ON u."id" = t."createdById" AND u."role" = 'CLIENT'
WHERE t."taskType" = 'CLIENT_CONCERN' AND t."parentTaskId" IS NULL;

INSERT INTO "ClientConcernAttachment" ("id", "concernId", "kind", "storagePath", "filename", "mimeType", "sizeBytes", "caption", "createdAt")
SELECT 'cca_' || a."id", 'cc_' || a."taskId", a."kind", a."storagePath", a."filename", a."mimeType", a."sizeBytes", a."caption", a."createdAt"
FROM "TaskAttachment" a
WHERE EXISTS (SELECT 1 FROM "ClientConcern" c WHERE c."id" = 'cc_' || a."taskId");
