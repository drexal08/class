"use server";

import { requireUser } from "@/lib/auth/guards";
import { isDevAuthEnabled, isFirebaseAdminConfigured } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma";
import type { ActionState } from "@/lib/types";
import { revalidatePath } from "next/cache";

/** Permanently removes a teacher or student account and its personal records. */
export async function deleteOwnAccountAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const user = await requireUser();
    const confirmation = String(formData.get("confirmation") ?? "").trim().toLowerCase();
    if (confirmation !== user.email.toLowerCase()) {
      return { error: "Enter your account email to confirm deletion." };
    }
    if (user.isAdmin || user.platformRole === "SUPERUSER") {
      return { error: "An administrator account cannot be deleted from settings." };
    }
    if (user.role !== "TEACHER" && user.role !== "STUDENT") {
      return { error: "This account cannot be deleted here." };
    }

    const [adminMembership, ownedCourses, identities] = await Promise.all([
      prisma.schoolMember.count({
        where: { userId: user.id, role: "ADMIN", status: "ACTIVE" },
      }),
      prisma.course.count({ where: { teacherId: user.id } }),
      prisma.authIdentity.findMany({
        where: { userId: user.id, provider: "firebase" },
        select: { providerUid: true },
      }),
    ]);

    if (adminMembership > 0) {
      return {
        error:
          "Transfer school admin access to another person before deleting this account.",
      };
    }
    if (ownedCourses > 0) {
      return {
        error:
          "Transfer or delete your classes before deleting this account.",
      };
    }

    const firebaseUids = [
      ...new Set([
        user.id,
        ...identities.map((item: { providerUid: string }) => item.providerUid),
      ]),
    ];
    let firebaseAuth: Awaited<ReturnType<typeof getAdminAuth>> = null;
    if (isFirebaseAdminConfigured()) {
      firebaseAuth = await getAdminAuth();
      if (!firebaseAuth) {
        return { error: "Account deletion is temporarily unavailable. Try again later." };
      }
    } else if (!isDevAuthEnabled()) {
      return {
        error:
          "Account deletion is unavailable because authentication is not configured on this server.",
      };
    }

    // Database relations cascade student work, attendance and marks. The
    // ownership checks above protect school administrators and teacher-owned
    // classes from being orphaned or removed as a side effect.
    await prisma.user.delete({ where: { id: user.id } });

    if (firebaseAuth) {
      for (const uid of firebaseUids) {
        try {
          await firebaseAuth.deleteUser(uid);
        } catch (error) {
          const code =
            typeof error === "object" && error !== null && "code" in error
              ? String((error as { code?: unknown }).code)
              : "";
          if (code !== "auth/user-not-found") {
            // The LMS account is already gone. Keep the session unusable and
            // report the provider cleanup failure to operations.
            console.error("[account] Could not remove Firebase identity", error);
          }
        }
      }
    }

    revalidatePath("/settings");
    return { success: true };
  } catch (error) {
    console.error("[account] Could not delete account", error);
    return { error: "Could not delete this account. Please try again." };
  }
}
