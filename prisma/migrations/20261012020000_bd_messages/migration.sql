-- CreateTable
CREATE TABLE "BdMessage" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BdMessage_projectId_createdAt_idx" ON "BdMessage"("projectId", "createdAt");

-- AddForeignKey
ALTER TABLE "BdMessage" ADD CONSTRAINT "BdMessage_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdMessage" ADD CONSTRAINT "BdMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
