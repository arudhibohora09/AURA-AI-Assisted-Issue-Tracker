-- Add a short, human-readable sequential ticket number, independent of the cuid primary key.
CREATE SEQUENCE IF NOT EXISTS "Task_number_seq";
ALTER TABLE "Task" ADD COLUMN "number" INTEGER;
ALTER TABLE "Task" ALTER COLUMN "number" SET DEFAULT nextval('"Task_number_seq"');
UPDATE "Task" SET "number" = nextval('"Task_number_seq"') WHERE "number" IS NULL;
ALTER TABLE "Task" ALTER COLUMN "number" SET NOT NULL;
ALTER SEQUENCE "Task_number_seq" OWNED BY "Task"."number";
CREATE UNIQUE INDEX "Task_number_key" ON "Task"("number");
