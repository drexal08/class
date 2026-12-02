CREATE TABLE "PendingAccountMerge" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "primaryUserId" TEXT NOT NULL,
    "duplicateUserId" TEXT NOT NULL,
    "matchedName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingAccountMerge_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PendingAccountMerge_schoolId_primaryUserId_duplicateUserId_key"
ON "PendingAccountMerge"("schoolId", "primaryUserId", "duplicateUserId");

CREATE INDEX "PendingAccountMerge_duplicateUserId_createdAt_idx"
ON "PendingAccountMerge"("duplicateUserId", "createdAt");

ALTER TABLE "PendingAccountMerge"
ADD CONSTRAINT "PendingAccountMerge_schoolId_fkey"
FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PendingAccountMerge"
ADD CONSTRAINT "PendingAccountMerge_primaryUserId_fkey"
FOREIGN KEY ("primaryUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PendingAccountMerge"
ADD CONSTRAINT "PendingAccountMerge_duplicateUserId_fkey"
FOREIGN KEY ("duplicateUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
