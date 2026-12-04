-- CreateEnum
CREATE TYPE "EnvironmentType" AS ENUM ('DEVELOPMENT', 'TESTING', 'STAGING', 'PRODUCTION');

-- CreateEnum
CREATE TYPE "DevLinkKind" AS ENUM ('BRANCH', 'COMMIT', 'PULL_REQUEST', 'DEPLOYMENT');

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "githubRepo" TEXT,
ADD COLUMN     "githubSecret" TEXT,
ADD COLUMN     "keyPrefix" TEXT,
ADD COLUMN     "smartCommits" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "DevEnvironment" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "EnvironmentType" NOT NULL,
    "branch" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevEnvironment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevLink" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "kind" "DevLinkKind" NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT,
    "state" TEXT,
    "author" TEXT,
    "branch" TEXT,
    "baseBranch" TEXT,
    "sha" TEXT,
    "environment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GithubDelivery" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GithubDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DevEnvironment_projectId_name_key" ON "DevEnvironment"("projectId", "name");

-- CreateIndex
CREATE INDEX "DevLink_projectId_kind_baseBranch_idx" ON "DevLink"("projectId", "kind", "baseBranch");

-- CreateIndex
CREATE UNIQUE INDEX "DevLink_taskId_kind_externalId_key" ON "DevLink"("taskId", "kind", "externalId");

-- CreateIndex
CREATE INDEX "GithubDelivery_projectId_createdAt_idx" ON "GithubDelivery"("projectId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Project_keyPrefix_key" ON "Project"("keyPrefix");

-- CreateIndex
CREATE UNIQUE INDEX "Project_githubRepo_key" ON "Project"("githubRepo");

-- AddForeignKey
ALTER TABLE "DevEnvironment" ADD CONSTRAINT "DevEnvironment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevLink" ADD CONSTRAINT "DevLink_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevLink" ADD CONSTRAINT "DevLink_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubDelivery" ADD CONSTRAINT "GithubDelivery_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill ticket-key prefixes for existing projects (first 4 letters of the name; numbered when two collide).
WITH base AS (
  SELECT id, COALESCE(NULLIF(UPPER(LEFT(REGEXP_REPLACE("name", '[^A-Za-z]', '', 'g'), 4)), ''), 'PRJ') AS p, "createdAt" FROM "Project" WHERE "keyPrefix" IS NULL
), ranked AS (
  SELECT id, p, ROW_NUMBER() OVER (PARTITION BY p ORDER BY "createdAt", id) AS n FROM base
)
UPDATE "Project" pr SET "keyPrefix" = CASE WHEN r.n = 1 THEN r.p ELSE r.p || r.n::text END FROM ranked r WHERE pr.id = r.id;

-- Default environments for every project.
INSERT INTO "DevEnvironment" ("id", "projectId", "name", "type", "branch")
SELECT 'env_' || md5(random()::text || p.id || e.name), p.id, e.name, e.type::"EnvironmentType", e.branch
FROM "Project" p, (VALUES ('Development', 'DEVELOPMENT', 'develop'), ('Staging', 'STAGING', 'staging'), ('Production', 'PRODUCTION', 'main')) AS e(name, type, branch);
