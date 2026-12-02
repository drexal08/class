"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";

import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteOwnAccountAction } from "@/lib/actions/account-actions";
import { signOutClient } from "@/lib/firebase/client";
import { EMPTY_ACTION_STATE, type ActionState } from "@/lib/types";

export function DeleteAccountForm({ email }: { email: string }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    deleteOwnAccountAction,
    EMPTY_ACTION_STATE,
  );

  useEffect(() => {
    if (!state.success) return;
    void (async () => {
      await fetch("/api/auth/session", { method: "DELETE" }).catch(() => undefined);
      await signOutClient().catch(() => undefined);
      router.replace("/login?accountDeleted=1");
      router.refresh();
    })();
  }, [router, state.success]);

  return (
    <Card className="border-danger/40 p-6">
      <h2 className="micro-label text-danger">Delete account</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        Permanently remove your account and personal class records. This cannot
        be undone. School administrators must transfer their access first, and
        teachers must transfer or delete classes they own.
      </p>
      <form action={formAction} className="mt-4 space-y-3">
        <FormError message={state.error} />
        <div className="space-y-2">
          <Label htmlFor="delete-account-confirmation">
            Type <span className="font-semibold text-foreground">{email}</span> to confirm
          </Label>
          <Input
            id="delete-account-confirmation"
            name="confirmation"
            type="email"
            autoComplete="email"
            required
            disabled={pending || state.success}
            className="max-w-md"
          />
        </div>
        <Button variant="destructive" type="submit" disabled={pending || state.success}>
          {pending ? "Deleting account…" : "Permanently delete my account"}
        </Button>
      </form>
    </Card>
  );
}
