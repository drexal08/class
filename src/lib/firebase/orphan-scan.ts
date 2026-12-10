import "server-only";

import { getAdminAuth } from "@/lib/firebase/admin";
import {
  findOrphanAccounts,
  type FirebaseUser,
  type KnownAccount,
  type OrphanAccount,
} from "@/lib/firebase/orphan-accounts";
import { prisma } from "@/lib/prisma";

/** The Firebase page size for `listUsers`. */
const PAGE_SIZE = 1000;

/** Every account in the Firebase project, read page by page. */
export async function listFirebaseUsers(): Promise<FirebaseUser[]> {
  const auth = await getAdminAuth();
  if (!auth) throw new Error("Firebase Admin is not configured");

  const users: FirebaseUser[] = [];
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(PAGE_SIZE, pageToken);
    for (const user of page.users) {
      users.push({ uid: user.uid, email: user.email ?? null, disabled: user.disabled });
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return users;
}

/** Every account the application knows about. */
export async function listKnownAccounts(): Promise<KnownAccount[]> {
  const users = (await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      identities: {
        where: { provider: "firebase" },
        select: { providerUid: true },
      },
    },
  })) as Array<{
    id: string;
    email: string;
    identities: Array<{ providerUid: string }>;
  }>;
  return users.map((user) => ({
    id: user.id,
    email: user.email,
    identities: user.identities.map((identity) => identity.providerUid),
  }));
}

/**
 * The Firebase accounts that no LMS account claims.
 *
 * These are the accounts left behind by a cohort deletion that ran before
 * the cleanup existed. The students behind them can still sign in to a class
 * that no longer exists.
 */
export async function listOrphanAccounts(): Promise<OrphanAccount[]> {
  const [firebaseUsers, known] = await Promise.all([
    listFirebaseUsers(),
    listKnownAccounts(),
  ]);
  return findOrphanAccounts(firebaseUsers, known);
}
