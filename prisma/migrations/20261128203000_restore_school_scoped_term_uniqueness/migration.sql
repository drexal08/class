-- Terms belong to a school. Two schools may both have "Term 1" for the same
-- academic year, so the uniqueness rule must include schoolId.
--
-- The preceding schema-alignment migration temporarily recreated the older
-- global index. Restore the school-scoped invariant introduced by the SDMS
-- migration and documented in docs/sdms-implementation-handoff.md.

DROP INDEX IF EXISTS "Term_academicYear_name_key";

CREATE UNIQUE INDEX IF NOT EXISTS "Term_schoolId_academicYear_name_key"
  ON "Term"("schoolId", "academicYear", "name");
