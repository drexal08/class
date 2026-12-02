UPDATE "Course" AS course
SET "kind" = 'STREAM',
    "subject" = NULL
FROM "Combination" AS combination
WHERE course."combinationId" = combination."id"
  AND course."kind" = 'SUBJECT'
  AND lower(trim(course."name")) = lower(trim(combination."name"))
  AND lower(trim(coalesce(course."subject", ''))) = lower(trim(combination."name"));

UPDATE "Course" AS course
SET "kind" = 'STREAM',
    "subject" = NULL
FROM "Cohort" AS cohort
WHERE course."cohortId" = cohort."id"
  AND course."kind" = 'SUBJECT'
  AND lower(trim(course."name")) IN (
    lower(trim(cohort."label")),
    lower(trim(cohort."grade"))
  )
  AND lower(trim(coalesce(course."subject", ''))) IN (
    lower(trim(cohort."label")),
    lower(trim(cohort."grade"))
  );
