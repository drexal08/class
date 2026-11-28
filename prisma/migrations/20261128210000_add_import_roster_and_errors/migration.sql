-- Keep the import history honest.
--
-- `roster` records the student codes an import provisioned, so the credentials
-- handout describes the roster as it was handed out instead of the roster as
-- it happens to look today. `errors` keeps the per-row failures that the
-- admin saw when the import ran.
--
-- The unique index makes re-running the same workbook idempotent: the second
-- run updates the existing history row instead of adding a duplicate.

ALTER TABLE "CohortImport"
  ADD COLUMN IF NOT EXISTS "roster" JSONB,
  ADD COLUMN IF NOT EXISTS "errors" JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS "CohortImport_cohortId_fileHash_key"
  ON "CohortImport"("cohortId", "fileHash");
