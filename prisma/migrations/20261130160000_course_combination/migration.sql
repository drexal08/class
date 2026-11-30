-- A cohort is one class; its academic streams are the classes inside it.
-- The teacher sets work for a stream rather than for the whole year group.
ALTER TABLE "Course" ADD COLUMN "combinationId" TEXT;

CREATE INDEX "Course_combinationId_idx" ON "Course"("combinationId");

ALTER TABLE "Course"
ADD CONSTRAINT "Course_combinationId_fkey"
FOREIGN KEY ("combinationId") REFERENCES "Combination"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
