"use client";

import { GraduationCap, School, type LucideIcon } from "lucide-react";

import { AuthError } from "@/components/auth/auth-alert";
import type { AuthOutcome } from "@/components/auth/auth-client";
import { Button } from "@/components/ui/button";
import type { Role } from "@/lib/credentials";

/** The server's "this is a new account, what is it?" answer. */
export type RoleQuestion = Extract<AuthOutcome, { status: "needs-role" }>;

/**
 * The one question a new person is asked.
 *
 * A Google sign-in can only be finished once the server knows whether the
 * account is for teaching or for learning, so the form hands the question to
 * the person directly. A student can use an imported school account or create
 * a student account and join with a class code.
 */
export function RoleQuestionScreen({
  question,
  error,
  pending,
  onAnswer,
  onBack,
}: {
  question: RoleQuestion;
  error: string | null;
  pending: boolean;
  onAnswer: (role: Role) => void;
  onBack: () => void;
}) {
  return (
    <div className="w-full max-w-md">
      <p className="text-sm font-medium text-muted-foreground">
        One quick question
      </p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">
        What are you here for?
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {question.displayName
          ? `Welcome, ${question.displayName}. `
          : "Welcome. "}
        We use this to point you at the right classes.
      </p>

      <div className="mt-6 space-y-3">
        <RoleChoice
          icon={School}
          title="I'm a teacher"
          description="Create classes, invite students and set classwork."
          disabled={pending}
          onClick={() => onAnswer("TEACHER")}
        />
        <RoleChoice
          icon={GraduationCap}
          title="I'm a student"
          description="Join a class with the code your teacher shares."
          disabled={pending}
          onClick={() => onAnswer("STUDENT")}
        />
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Already on a school roster? You can keep signing in with your student
        number instead.
      </p>

      {error ? <AuthError message={error} /> : null}

      <Button
        type="button"
        variant="ghost"
        className="mt-4"
        disabled={pending}
        onClick={onBack}
      >
        Back
      </Button>
    </div>
  );
}

function RoleChoice({
  icon: Icon,
  title,
  description,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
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
