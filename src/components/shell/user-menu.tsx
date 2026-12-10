"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { LogOut, Settings, School } from "lucide-react";

import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOutClient } from "@/lib/firebase/client";
import type { SessionUser } from "@/lib/types";
import { ROLE_LABELS } from "@/lib/types";
import { displayNameOf } from "@/lib/utils";

export function UserMenu({
  user,
  joinSchoolHref,
}: {
  user: SessionUser;
  joinSchoolHref?: string | null;
}) {
  const isSuperuser = user.platformRole === "SUPERUSER";
  const router = useRouter();

  async function signOut() {
    // Clear the Firebase client session first, then the server cookie, so the
    // SDK cannot silently re-authenticate on the next page load.
    await signOutClient().catch(() => undefined);
    await fetch("/api/auth/session", { method: "DELETE" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full"
          aria-label="Account menu"
        >
          <UserAvatar user={user} className="size-8" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate font-medium">{displayNameOf(user)}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">
            {user.email}
          </span>
          <span className="mt-1 text-xs font-normal text-muted-foreground">
            {isSuperuser
              ? "Platform superuser"
              : `${ROLE_LABELS[user.role]}${user.isAdmin ? " · Admin" : ""}`}
          </span>
        </DropdownMenuLabel>

        <DropdownMenuSeparator />

        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings />
            Settings
          </Link>
        </DropdownMenuItem>

        {/* The school console and the platform console are in the navigation
            already: a school admin sees "School Admin" and the superuser sees
            "Platform" in the bar above. Repeating them here gave the same
            destination two names and no new way to reach it. */}
        {/* A teacher without a staff team joins a school with the school's
            own code. */}
        {joinSchoolHref && (
          <DropdownMenuItem asChild>
            <Link href={joinSchoolHref}>
              <School />
              Join a school
            </Link>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator />

        <DropdownMenuItem variant="destructive" onSelect={() => void signOut()}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
