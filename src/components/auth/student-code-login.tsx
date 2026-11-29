"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Hash, KeyRound, Loader2 } from "lucide-react";

/**
 * The student door.
 *
 * A student signs in with the number on their school list and the password
 * their teacher hands out. There is no class code: the number is enough to
 * find the student, and a class code would only stop them signing in on a
 * different device.
 */
export function StudentCodeLogin({ next = "/dashboard" }: { next?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") ?? next;

  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);

    try {
      const response = await fetch("/api/auth/student-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error ?? "Code or password is incorrect.");
        setPending(false);
        return;
      }

      if (data.needsRole) {
        // This shouldn't happen for imported students, but handle it
        setError("Account needs role configuration. Contact your teacher.");
        setPending(false);
        return;
      }

      toast.success("Signed in");
      router.push(nextPath);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <FormError message={error} />

      <div className="space-y-2">
        <Label htmlFor="student-code">Student number</Label>
        <div className="relative">
          <Hash
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id="student-code"
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ""))}
            placeholder="AB00123456"
            autoCapitalize="characters"
            autoComplete="off"
            className="pl-10 font-mono uppercase tracking-wide"
            disabled={pending}
            required
          />
        </div>
        <p className="text-xs text-muted-foreground">
          The student number on your school list. No class code needed.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="student-password">Password</Label>
        <div className="relative">
          <KeyRound
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id="student-password"
            name="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your class password"
            autoComplete="current-password"
            className="pl-10"
            disabled={pending}
            required
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Your teacher gives this out with the class list. Change it once you are
          in.
        </p>
      </div>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? (
          <>
            <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
            Signing in…
          </>
        ) : (
          "Sign in"
        )}
      </Button>
    </form>
  );
}
