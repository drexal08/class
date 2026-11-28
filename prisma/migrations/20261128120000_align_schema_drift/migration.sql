-- Align the database with prisma/schema.prisma.
--
-- These changes were present in the schema but never captured in a migration,
-- so `prisma migrate status` reported "up to date" while queries against the
-- new fields failed with P2022. The affected tables were empty at the time this
-- migration was written; the UPDATE keeps it safe on a populated database too.

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "AssignmentMode" AS ENUM ('SINGLE', 'SHARED_WORK', 'ANNOUNCEMENT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- DropIndex
DROP INDEX IF EXISTS "Term_schoolId_academicYear_name_key";

-- AlterTable
ALTER TABLE "AssignmentGroup"
  ADD COLUMN IF NOT EXISTS "acceptingSubmissions" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "allowLateSubmissions" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "dueDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "maxPoints" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "mode" "AssignmentMode" NOT NULL DEFAULT 'SINGLE',
  ADD COLUMN IF NOT EXISTS "published" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "type" "AssignmentType" NOT NULL DEFAULT 'ASSIGNMENT',
  ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

UPDATE "AssignmentGroup"
SET "updatedAt" = COALESCE("updatedAt", "createdAt", NOW())
WHERE "updatedAt" IS NULL;

ALTER TABLE "AssignmentGroup" ALTER COLUMN "updatedAt" SET NOT NULL;

-- AlterTable
ALTER TABLE "Cohort" ADD COLUMN IF NOT EXISTS "homeroomCourseId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Cohort_homeroomCourseId_key" ON "Cohort"("homeroomCourseId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Term_academicYear_name_key" ON "Term"("academicYear", "name");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Cohort"
    ADD CONSTRAINT "Cohort_homeroomCourseId_fkey"
    FOREIGN KEY ("homeroomCourseId") REFERENCES "Course"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
