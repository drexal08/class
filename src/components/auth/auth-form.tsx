"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { AuthAlert, AuthError } from "@/components/auth/auth-alert";
import {
  devSignInAction,
  googleAction,
  goTo,
  signInAction,
  signUpAction,
  type AuthOutcome,
} from "@/components/auth/auth-client";
import { AuthDoors } from "@/components/auth/auth-doors";
import {
  RoleQuestionScreen,
  type RoleQuestion,
} from "@/components/auth/role-question";
import type { Role } from "@/lib/credentials";
import { warmUpFirebaseAuth } from "@/lib/firebase/client";

type Mode = "signin" | "signup";

/**
 * The sign-in and sign-up form.
 *
 * There are three doors. Google is the one most people come through.
 * Students arrive with the number on their school list. The email door is
 * for teachers, and is also where an account is made.
 */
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
  // Email signup asks for a role explicitly. Google signup always asks after
  // Firebase identifies whether this is a new or returning account.
  const [role, setRole] = useState<Role | "">("");
  const [roleQuestion, setRoleQuestion] = useState<RoleQuestion | null>(null);
  const isSignUp = mode === "signup";

  // Firebase is the real path; dev sign-in exists so the app is usable locally
  // before anyone has set up a Firebase project.
  const useDevMode = !firebaseEnabled && devEnabled;

  // Start the Firebase SDK while the page is idle. Doing it at click time
  // delays `window.open` past Chrome's activation window on a slow link, which
  // makes the browser block the Google popup.
  useEffect(() => {
    if (firebaseEnabled) warmUpFirebaseAuth();
  }, [firebaseEnabled]);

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
  // New Google accounts choose whether they are teachers or students.
  if (roleQuestion) {
    return (
      <RoleQuestionScreen
        question={roleQuestion}
        error={error}
        pending={pending}
        onAnswer={answerRole}
        onBack={() => setRoleQuestion(null)}
      />
    );
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-7">
        <p className="micro-label">
          {isSignUp ? "Create an account" : "Welcome back"}
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight">
          {isSignUp
            ? "Join your school"
            : "Sign in to your classes"}
        </h1>
        <p className="mt-2 text-xs text-muted-foreground">
          {isSignUp
            ? "Teachers can create classes. Students can join with a class code, or sign in with the student number their school gives them."
            : "Students can use their student number or Google. Teachers can sign in with Google or email."}
        </p>
        {isSignUp ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            Students with a school roster account can still use their student
            number. Students without one can continue with Google and join a
            class using a code from their teacher.
          </p>
        ) : null}
      </div>

      {unavailable ? (
        <AuthAlert>
          Authentication is not configured on this deployment. Add your Firebase
          keys, or set <code className="font-mono">AUTH_DEV_MODE=true</code> for
          local development — see SETUP.md.
        </AuthAlert>
      ) : null}

      {useDevMode ? (
        <div className="mb-5 rounded-md border border-warning/20 bg-warning-muted px-3 py-2.5 text-xs text-warning">
          <span className="font-medium">Development sign-in.</span> Firebase is
          not configured, so any email signs you in without a password. Never
          enable this in production.
        </div>
      ) : null}

      {/* A student who told us the name on the list is not theirs was signed
          out on purpose. Say so plainly rather than letting them try again. */}
      {params.get("disputed") === "1" ? (
        <div className="mb-5 rounded-md border border-info/20 bg-info-muted px-3 py-2.5 text-sm text-info">
          <span className="font-medium">Your school has been told.</span> Ask
          your teacher to fix the list before you sign in again.
        </div>
      ) : null}

      {error ? <AuthError message={error} /> : null}

      {/* Signing up means making an account, so the email form leads. Signing
          in leads with the door most people came through. */}
      <AuthDoors
        isSignUp={isSignUp}
        firebaseEnabled={firebaseEnabled}
        useDevMode={useDevMode}
        unavailable={unavailable}
        pending={pending}
        role={role}
        next={params.get("next")}
        onRoleChange={setRole}
        onSubmit={onSubmit}
        onGoogle={() => run(() => googleAction())}
      />

      <p className="mt-7 text-center text-xs text-muted-foreground">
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
