"use client";

import { GraduationCap, User } from "lucide-react";

import { EmailCredentialsForm } from "@/components/auth/email-credentials-form";
import { GoogleMark } from "@/components/auth/google-mark";
import type { Role } from "@/lib/credentials";
import { StudentCodeLogin } from "@/components/auth/student-code-login";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export interface AuthDoorsProps {
  isSignUp: boolean;
  firebaseEnabled: boolean;
  useDevMode: boolean;
  unavailable: boolean;
  pending: boolean;
  role: Role | "";
  next: string | null;
  onRoleChange: (role: Role) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onGoogle: () => void;
}

/**
 * The three ways in.
 *
 * Google is the door most people arrive through. Students come with the
 * number on their school list. The email door is for teachers, and is also
 * where an account is made.
 *
 * Students never sign up: their account is made by the school's roster
 * import, so the student tab exists on sign-in only.
 */
export function AuthDoors({
  isSignUp,
  firebaseEnabled,
  useDevMode,
  unavailable,
  pending,
  role,
  next,
  onRoleChange,
  onSubmit,
  onGoogle,
}: AuthDoorsProps) {
  return (
    <Tabs
      defaultValue={isSignUp ? "email" : firebaseEnabled ? "google" : "student"}
      className="space-y-5"
    >
      <TabsList
        className={cn("grid w-full", isSignUp ? "grid-cols-2" : "grid-cols-3")}
      >
        <TabsTrigger value="google" disabled={!firebaseEnabled}>
          <GoogleMark className="mr-2 size-4" /> Google
        </TabsTrigger>
        {!isSignUp ? (
          <TabsTrigger value="student">
            <GraduationCap className="mr-2 size-4" aria-hidden /> Student
          </TabsTrigger>
        ) : null}
        <TabsTrigger value="email">
          <User className="mr-2 size-4" aria-hidden /> Email
        </TabsTrigger>
      </TabsList>

      <TabsContent value="google" className="space-y-4">
        {firebaseEnabled ? (
          <>
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full"
              disabled={pending}
              onClick={onGoogle}
            >
              <GoogleMark className="size-4" />
              {pending ? "Opening Google…" : "Continue with Google"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Teachers and students with a school Google account can use this.
            </p>
          </>
        ) : (
          <p className="text-center text-sm text-muted-foreground">
            Google sign-in is not configured. Add Firebase keys to enable it.
          </p>
        )}
      </TabsContent>

      <TabsContent value="student" className="space-y-4">
        <StudentCodeLogin next={next ?? undefined} />
      </TabsContent>

      <TabsContent value="email" className="space-y-4">
        <EmailCredentialsForm
          isSignUp={isSignUp}
          role={role}
          onRoleChange={onRoleChange}
          unavailable={unavailable}
          pending={pending}
          useDevMode={useDevMode}
          onSubmit={onSubmit}
        />
      </TabsContent>
    </Tabs>
  );
}
