ALTER TABLE "Project" ADD COLUMN "linkGroup" TEXT;
ALTER TABLE "Task" ADD COLUMN "sharedId" TEXT;

CREATE INDEX "Project_linkGroup_idx" ON "Project"("linkGroup");
CREATE UNIQUE INDEX "Task_sharedId_projectId_key" ON "Task"("sharedId", "projectId");
