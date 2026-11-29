import type { MergeInput, MergeSummary, Transaction } from "./merge-accounts";

/** The bridge profile and the legacy claim are keyed by the person. */
export async function moveBridgeData(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
  summary: MergeSummary,
): Promise<void> {
  const bridgeProfile = await tx.bridgeProfile.findUnique({
    where: { userId: duplicate.id },
  });
  if (bridgeProfile) {
    const keptProfile = await tx.bridgeProfile.findUnique({
      where: { userId: primary.id },
    });
    if (keptProfile) {
      await tx.bridgeProfile.delete({ where: { userId: duplicate.id } });
      summary.discarded += 1;
    } else if (
      bridgeProfile.username &&
      (await tx.bridgeProfile.findUnique({
        where: { username: bridgeProfile.username },
      }))
    ) {
      // The name is taken by somebody else: keep the profile, drop the
      // name rather than fail the whole merge.
      await tx.bridgeProfile.update({
        where: { userId: duplicate.id },
        data: { userId: primary.id, username: null },
      });
    } else {
      await tx.bridgeProfile.update({
        where: { userId: duplicate.id },
        data: { userId: primary.id },
      });
    }
  }

  // A claimed legacy student row belongs to one person only.
  const legacyClaim = await tx.bridgeLegacyStudent.findUnique({
    where: { claimedByUserId: duplicate.id },
  });
  if (legacyClaim) {
    const keptClaim = await tx.bridgeLegacyStudent.findUnique({
      where: { claimedByUserId: primary.id },
    });
    await tx.bridgeLegacyStudent.update({
      where: { id: legacyClaim.id },
      data: { claimedByUserId: keptClaim ? null : primary.id },
    });
  }
}

/** School membership: the kept membership wins, and keeps its rights. */
export async function moveSchoolMemberships(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
  summary: MergeSummary,
): Promise<void> {
  const memberships = await tx.schoolMember.findMany({
    where: { userId: duplicate.id },
  });

  for (const membership of memberships) {
    const existing = await tx.schoolMember.findUnique({
      where: {
        schoolId_userId: {
          schoolId: membership.schoolId,
          userId: primary.id,
        },
      },
    });
    if (!existing) {
      await tx.schoolMember.update({
        where: { id: membership.id },
        data: { userId: primary.id },
      });
      summary.schools += 1;
      continue;
    }
    if (membership.role === "ADMIN" && existing.role === "TEACHER") {
      await tx.schoolMember.update({
        where: { id: existing.id },
        data: { role: "ADMIN" },
      });
    }
    if (membership.status === "ACTIVE" && existing.status !== "ACTIVE") {
      await tx.schoolMember.update({
        where: { id: existing.id },
        data: { status: "ACTIVE" },
      });
    }
    await tx.schoolMember.delete({ where: { id: membership.id } });
    summary.discarded += 1;
  }
}

/** Cohort membership: the kept membership wins, and keeps the claim. */
export async function moveCohortMemberships(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
  summary: MergeSummary,
): Promise<void> {
  const memberships = await tx.cohortMember.findMany({
    where: { userId: duplicate.id },
  });

  for (const membership of memberships) {
    const existing = await tx.cohortMember.findUnique({
      where: {
        cohortId_userId: {
          cohortId: membership.cohortId,
          userId: primary.id,
        },
      },
    });
    if (!existing) {
      await tx.cohortMember.update({
        where: { id: membership.id },
        data: { userId: primary.id },
      });
      summary.cohorts += 1;
      continue;
    }
    if (membership.status === "ACTIVE" && existing.status !== "ACTIVE") {
      await tx.cohortMember.update({
        where: { id: existing.id },
        data: { status: "ACTIVE" },
      });
    }
    if (membership.claimedAt && !existing.claimedAt) {
      await tx.cohortMember.update({
        where: { id: existing.id },
        data: {
          claimedAt: membership.claimedAt,
          claimedIpHash: membership.claimedIpHash,
        },
      });
    }
    if (membership.mustChangePassword && !existing.mustChangePassword) {
      await tx.cohortMember.update({
        where: { id: existing.id },
        data: { mustChangePassword: true },
      });
    }
    await tx.cohortMember.delete({ where: { id: membership.id } });
    summary.discarded += 1;
  }
}

/** Sign-in identities: one identity belongs to one account. */
export async function moveIdentities(
  tx: Transaction,
  { primary, duplicate }: MergeInput,
  summary: MergeSummary,
): Promise<void> {
  const identities = await tx.authIdentity.findMany({
    where: { userId: duplicate.id },
  });

  for (const identity of identities) {
    const existing = await tx.authIdentity.findUnique({
      where: {
        provider_projectId_providerUid: {
          provider: identity.provider,
          projectId: identity.projectId,
          providerUid: identity.providerUid,
        },
      },
    });
    if (existing) {
      await tx.authIdentity.delete({ where: { id: identity.id } });
      summary.discarded += 1;
      continue;
    }
    await tx.authIdentity.update({
      where: { id: identity.id },
      data: { userId: primary.id },
    });
    summary.identities += 1;
  }
}
