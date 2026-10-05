-- CreateEnum
CREATE TYPE "DeployTarget" AS ENUM ('STAGING', 'PRODUCTION');

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "deployTarget" "DeployTarget";
