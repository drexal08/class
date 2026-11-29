"use client";

import { DisputeQueue } from "@/components/school/dispute-queue";

import type { DisputeRecord } from "./types";

/**
 * The claim disputes waiting on an admin.
 *
 * A student who signs in with a number that is not theirs files a dispute
 * instead of taking the class. Until the admin releases the code, the student
 * cannot sign in, so this queue is the whole reason their account works again.
 */
export function DisputesTab({ disputes }: { disputes: DisputeRecord[] }) {
  return (
    <DisputeQueue
      disputes={disputes.map((dispute) => ({
        id: dispute.id,
        code: dispute.code,
        note: dispute.note,
        createdAt: dispute.createdAt.toISOString(),
        cohortId: dispute.member.cohortId,
        cohortLabel: dispute.member.cohort.label,
        member: { id: dispute.member.id, user: dispute.member.user },
        candidates: dispute.member.cohort.members
          .filter((candidate) => candidate.id !== dispute.member.id)
          .map((candidate) => ({
            id: candidate.id,
            studentCode: candidate.user.studentCode,
            displayName: candidate.user.displayName,
            nameAsImported: candidate.user.nameAsImported,
          })),
      }))}
    />
  );
}
