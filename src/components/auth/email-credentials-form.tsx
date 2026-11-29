"use client";

import { Loader2 } from "lucide-react";

import type { Role } from "@/components/auth/role-question";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * The email door.
 *
 * Signing up means making an account, so the form asks for a name, an email
 * and a password. Signing in asks for the last two. The password field is
 * left out entirely in development mode, where no password exists.
 */
export function EmailCredentialsForm({
  isSignUp,
  role,
  onRoleChange,
  unavailable,
  pending,
  useDevMode,
  onSubmit,
}: {
  isSignUp: boolean;
  role: Role | "";
  onRoleChange: (role: Role) => void;
  unavailable: boolean;
  pending: boolean;
  useDevMode: boolean;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {isSignUp ? (
        <div className="space-y-2">
          <Label htmlFor="displayName">Full name</Label>
          <Input
            id="displayName"
            name="displayName"
            autoComplete="name"
            placeholder="Ada Lovelace"
            required={!useDevMode}
            disabled={unavailable || pending}
          />
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@school.edu"
          required
          disabled={unavailable || pending}
        />
      </div>

      {!useDevMode ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            {isSignUp ? (
              <span className="text-xs text-muted-foreground">
                8+ characters
              </span>
            ) : null}
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={isSignUp ? "new-password" : "current-password"}
            required
            disabled={unavailable || pending}
          />
        </div>
      ) : null}

      {isSignUp ? (
        <div className="space-y-2">
          <Label htmlFor="role">I am a</Label>
          <Select
            name="role"
            value={role}
            onValueChange={(value) => onRoleChange(value as Role)}
          >
            <SelectTrigger id="role" disabled={unavailable || pending}>
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TEACHER">Teacher</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Students do not sign up here. Their account comes from the
            school&apos;s roster, and they sign in with their student number.
            Teachers get a school code to join their staff team.
          </p>
        </div>
      ) : null}

      <Button
        type="submit"
        className="h-11 w-full"
        disabled={
          unavailable || pending || (isSignUp && role !== "TEACHER")
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {pending
          ? "Please wait…"
          : isSignUp
            ? "Create account"
            : "Sign in"}
      </Button>
    </form>
  );
}
