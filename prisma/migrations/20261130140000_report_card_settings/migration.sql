-- The school's report card template lives on the school row.
ALTER TABLE "School" ADD COLUMN "reportCardSettings" JSONB;
