"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, GraduationCap, Loader2, School, User } from "lucide-react";

import {
  devSignInAction,
  googleAction,
  goTo,
  signInAction,
  signUpAction,
  type AuthOutcome,
} from "@/components/auth/auth-client";
import { GoogleMark } from "@/components/auth/google-mark";
import { StudentCodeLogin } from "@/components/auth/student-code-login";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";
type Role = "TEACHER" | "STUDENT";

/** The server's "this is a new account, what is it?" answer. */
type RoleQuestion = Extract<AuthOutcome, { status: "needs-role" }>;

export function AuthForm({
  mode,
  firebaseEnabled,
  devEnabled,
}: {
  mode: Mode;
  firebaseEnabled: boolean;
  devEnabled: boolean;
}) {
  const params = useSearchParams();
  const next = params.get("next");

  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Signing up means becoming a teacher: a student account is made by the
  // school's roster import, so there is nothing for a person to choose.
  const [role, setRole] = useState<Role | "">(mode === "signup" ? "TEACHER" : "");
  const [roleQuestion, setRoleQuestion] = useState<RoleQuestion | null>(null);
  const isSignUp = mode === "signup";

  // Firebase is the real path; dev sign-in exists so the app is usable locally
  // before anyone has set up a Firebase project.
  const useDevMode = !firebaseEnabled && devEnabled;

  function handle(outcome: AuthOutcome) {
    if (outcome.status === "signed-in") {
      goTo(next);
      return;
    }
    if (outcome.status === "needs-role") {
      setRoleQuestion(outcome);
      setError(null);
      return;
    }
    setError(outcome.error);
  }

  function run(action: () => Promise<AuthOutcome>) {
    setError(null);
    startTransition(async () => {
      handle(await action());
    });
  }

  function answerRole(choice: Role) {
    if (!roleQuestion) return;
    setError(null);
    startTransition(async () => {
      try {
        handle(await roleQuestion.retry(choice));
      } catch {
        setError("Could not finish signing in. Please try again.");
      }
    });
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    run(() => {
      if (useDevMode) return devSignInAction(formData);
      return isSignUp ? signUpAction(formData) : signInAction(formData);
    });
  }

  const unavailable = !firebaseEnabled && !devEnabled;

  // A new account has to be told what it is before it is created. The sign-up
  // form asks directly; a Google sign-in is asked by the server, which is the
  // only place that knows whether the account is new.
  //
  // Only teachers are asked. Student accounts are made by the school's roster
  // import, so a person creating an account here is a teacher.
  if (roleQuestion) {
    return (
      <div className="w-full max-w-md">
        <p className="text-sm font-medium text-muted-foreground">
          One quick question
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          What are you here for?
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {roleQuestion.displayName
            ? `Welcome, ${roleQuestion.displayName}. `
            : "Welcome. "}
          We use this to point you at the right classes.
        </p>

        <div className="mt-6 space-y-3">
          <RoleChoice
            icon={School}
            title="I'm a teacher"
            description="Create classes, invite students and set classwork."
            disabled={pending}
            onClick={() => answerRole("TEACHER")}
          />
        </div>

        <p className="mt-4 text-xs text-muted-foreground">
          Students do not need an account: their school list makes one, and they
          sign in with their student number.
        </p>

        {error && (
          <Alert role="alert">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </Alert>
        )}

        <Button
          type="button"
          variant="ghost"
          className="mt-4"
          disabled={pending}
          onClick={() => setRoleQuestion(null)}
        >
          Back
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-7">
        <p className="text-sm font-medium text-muted-foreground">
          {isSignUp ? "Create an account" : "Welcome back"}
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          {isSignUp
            ? "Join your school"
            : "Sign in to your classes"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {isSignUp
            ? "Teachers join with a school code. Students sign in with the student number their school gives them."
            : "Students use their student number. Teachers can sign in with Google or email."}
        </p>
        {isSignUp ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Students do not sign up here — their account is made by the
            school&apos;s roster, and they sign in with their student number.
          </p>
        ) : null}
      </div>

      {unavailable && (
        <Alert>
          Authentication is not configured on this deployment. Add your Firebase
          keys, or set <code className="font-mono">AUTH_DEV_MODE=true</code> for
          local development — see SETUP.md.
        </Alert>
      )}

      {useDevMode && (
        <div className="mb-5 rounded-md border border-warning/20 bg-warning-muted px-3 py-2.5 text-xs text-warning">
          <span className="font-medium">Development sign-in.</span> Firebase is
          not configured, so any email signs you in without a password. Never
          enable this in production.
        </div>
      )}

      {/* A student who told us the name on the list is not theirs was signed
          out on purpose. Say so plainly rather than letting them try again. */}
      {params.get("disputed") === "1" && (
        <div className="mb-5 rounded-md border border-info/20 bg-info-muted px-3 py-2.5 text-sm text-info">
          <span className="font-medium">Your school has been told.</span> Ask
          your teacher to fix the list before you sign in again.
        </div>
      )}

      {error && (
        <Alert role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </Alert>
      )}

      {/* Signing up means making an account, so the email form leads. Signing
          in leads with the door most people came through.

          Students never sign up: their account is made by the school's roster
          import and they arrive through the student-number door. So the
          student tab exists on sign-in only. */}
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
          {!isSignUp && (
            <TabsTrigger value="student">
              <GraduationCap className="mr-2 size-4" aria-hidden /> Student
            </TabsTrigger>
          )}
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
                onClick={() => run(() => googleAction(role || undefined))}
              >
                <GoogleMark className="size-4" />
                Continue with Google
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
          <StudentCodeLogin next={params.get("next") ?? undefined} />
        </TabsContent>

        <TabsContent value="email" className="space-y-4">
          <form onSubmit={onSubmit} className="space-y-4">
            {isSignUp && (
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
            )}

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

            {!useDevMode && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  {isSignUp && (
                    <span className="text-xs text-muted-foreground">
                      8+ characters
                    </span>
                  )}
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
            )}

            {isSignUp && (
              <div className="space-y-2">
                <Label htmlFor="role">I am a</Label>
                <Select
                  name="role"
                  value={role}
                  onValueChange={(value) => setRole(value as Role)}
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
                  school&apos;s roster, and they sign in with their student
                  number. Teachers get a school code to join their staff team.
                </p>
              </div>
            )}

            <Button
              type="submit"
              className="h-11 w-full"
              disabled={
                unavailable || pending || (isSignUp && role !== "TEACHER")
              }
            >
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {pending
                ? "Please wait…"
                : isSignUp
                  ? "Create account"
                  : "Sign in"}
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      <p className="mt-7 text-center text-sm text-muted-foreground">
        {isSignUp ? "Already have an account?" : "New here?"}{" "}
        <Link
          href={isSignUp ? "/login" : "/register"}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          {isSignUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}

/** One of the two answers to "what is this account?". */
function RoleChoice({
  icon: Icon,
  title,
  description,
  disabled,
  onClick,
}: {
  icon: typeof GraduationCap;
  title: string;
  description: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className="h-auto w-full justify-start gap-3 py-3 text-left"
      disabled={disabled}
      onClick={onClick}
    >
      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0">
        <span className="block font-medium">{title}</span>
        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
          {description}
        </span>
      </span>
    </Button>
  );
}

function Alert({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "mb-5 flex items-start gap-2 rounded-md border border-danger/20 bg-danger-muted px-3 py-2.5 text-sm text-danger",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
