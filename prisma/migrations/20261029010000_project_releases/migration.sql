-- CreateEnum
CREATE TYPE "ReleaseLevel" AS ENUM ('FIRST', 'MAJOR', 'MINOR', 'BUGFIX', 'PATCH');

-- AlterTable
ALTER TABLE "Project" ADD COLUMN "startVersion" TEXT NOT NULL DEFAULT '1.0.0.0';

-- AlterTable
ALTER TABLE "Task" ADD COLUMN "architecturalChange" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "releaseId" TEXT;

-- CreateTable
CREATE TABLE "Release" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "major" INTEGER NOT NULL,
    "minor" INTEGER NOT NULL,
    "bugfix" INTEGER NOT NULL,
    "patch" INTEGER NOT NULL,
    "level" "ReleaseLevel" NOT NULL,
    "externalId" TEXT,
    "sha" TEXT,
    "environment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Release_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Release_projectId_version_key" ON "Release"("projectId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Release_projectId_externalId_key" ON "Release"("projectId", "externalId");

-- CreateIndex
CREATE INDEX "Release_projectId_createdAt_idx" ON "Release"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "Task_releaseId_idx" ON "Task"("releaseId");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "Release"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Release" ADD CONSTRAINT "Release_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
