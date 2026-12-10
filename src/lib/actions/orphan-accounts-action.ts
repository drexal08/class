"use server";

import { revalidatePath } from "next/cache";

import { runAction } from "@/lib/auth/guards";
import { getAdminAuth } from "@/lib/firebase/admin";
import { closeAccounts } from "@/lib/firebase/firebase-account-cleanup";
import {
  listFirebaseUsers,
  listKnownAccounts,
} from "@/lib/firebase/orphan-scan";
import { findOrphanAccounts, isProtectedAccount } from "@/lib/firebase/orphan-accounts";
import { prisma } from "@/lib/prisma";
import { requireSuperuser } from "@/lib/sdms/access";
import { DELETION_PHRASES } from "@/lib/sdms/deletion-phrases";
import type { ActionState } from "@/lib/types";

/**
 * Removes the Firebase accounts that no LMS account claims.
 *
 * A cohort deletion that ran before the cleanup existed removed the database
 * rows and left the sign-in accounts working: the students could still sign
 * in to a class that was gone. Nothing in the database can see those
 * accounts, so they have to be found in Firebase and compared with what the
 * application knows.
 *
 * The comparison is by UID and by email, because an account can be linked to
 * a row either way. The superuser's own account is never a candidate: it is
 * on the protected list whatever the comparison says.
 */
export async function deleteOrphanedFirebaseAccountsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const actor = await requireSuperuser();

    const typed = String(formData.get("confirmation") ?? "")
      .trim()
      .toUpperCase();
    if (typed !== DELETION_PHRASES.orphanAccounts) {
      return { error: `Type ${DELETION_PHRASES.orphanAccounts} to confirm.` };
    }

    const auth = await getAdminAuth();
    if (!auth) {
      return {
        error:
          "This deployment has no Firebase service account, so the orphan accounts cannot be found or closed.",
      };
    }

    const [firebaseUsers, known] = await Promise.all([
      listFirebaseUsers(),
      listKnownAccounts(),
    ]);

    const candidates = findOrphanAccounts(firebaseUsers, known).filter(
      (orphan) => orphan.uid !== actor.id && !isProtectedAccount(orphan, [actor.email]),
    );

    if (candidates.length === 0) {
      return {
        success: true,
        message: "No orphaned Firebase accounts were found.",
      };
    }

    // Candidate Firebase UIDs are the only identifiers passed here. Email
    // can be reused by another account between the scan and the deletion, so
    // resolving by email at this point could close an account we just learned
    // about. The shared helper batches UID lookups/deletes and disables any
    // UID Firebase refuses to delete.
    const cleanup = await closeAccounts(
      auth,
      candidates.map((candidate) => ({ id: candidate.uid, email: "" })),
    );

    await prisma.auditEvent.create({
      data: {
        actorId: actor.id,
        action: "FIREBASE_ORPHANS_DELETED",
        targetType: "FirebaseAccount",
        metadata: {
          candidates: candidates.length,
          closed: cleanup.closed,
          alreadyMissing: cleanup.missing,
          failed: cleanup.failed,
        },
      },
    });

    revalidatePath("/platform");
    if (cleanup.failed > 0) {
      return {
        error: `Closed ${cleanup.closed} of ${candidates.length} orphan accounts; ${cleanup.failed} could not be closed or disabled. The partial result was recorded in the audit log. Try again.`,
      };
    }

    return {
      success: true,
      message: `Closed ${cleanup.closed} orphaned Firebase account${cleanup.closed === 1 ? "" : "s"}${cleanup.missing > 0 ? `; ${cleanup.missing} had already been removed` : ""}.`,
    };
  });
}
