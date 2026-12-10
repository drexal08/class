"use client";

import { useRouter } from "next/navigation";

import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { signOutClient } from "@/lib/firebase/client";

/**
 * Signs the current person out and sends them to the sign-in page.
 *
 * Used where a page may be showing the wrong account: the person needs a way
 * back to the door, not a way to keep reading somebody else's console.
 */
export function SignOutButton({
  label = "Sign in as someone else",
  variant = "outline",
}: {
  label?: string;
  variant?: "outline" | "ghost" | "default";
}) {
  const router = useRouter();

  async function signOut() {
    await signOutClient().catch(() => undefined);
    await fetch("/api/auth/session", { method: "DELETE" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <Button type="button" variant={variant} size="sm" onClick={() => void signOut()}>
      <LogOut className="size-4" aria-hidden />
      {label}
    </Button>
  );
}
