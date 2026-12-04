-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'BUSINESS_MANAGER';

-- AlterTable
ALTER TABLE "ClientProfile" ADD COLUMN     "ownerId" TEXT;

-- AddForeignKey
ALTER TABLE "ClientProfile" ADD CONSTRAINT "ClientProfile_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
