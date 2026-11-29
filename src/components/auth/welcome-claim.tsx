"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle, Loader2, XCircle, Mail, SkipForward } from "lucide-react";

type PendingClaim = {
  id: string;
  user: { studentCode: string | null; displayName: string | null; nameAsImported: string | null };
  cohort: { id: string; label: string; academicYear: number; combination: { name: string }; school: { id: string; name: string } };
};

type Step = "confirm" | "dispute" | "contact-email";

/** The claim waiting on this student, or the reason there is not one. */
async function fetchPendingClaim(): Promise<PendingClaim | "signed-out" | "none"> {
  const res = await fetch("/api/auth/pending-claim");
  if (res.status === 401) return "signed-out";
  if (res.status === 404) return "none";
  if (!res.ok) throw new Error("Could not load claim information");
  return (await res.json()) as PendingClaim;
}

function claimName(claim: PendingClaim): string {
  return claim.user.displayName ?? claim.user.nameAsImported ?? "Unknown";
}

/** What the school has written down for this student. */
function ClaimDetails({ claim, name }: { claim: PendingClaim; name: string }) {
  return (
    <div className="rounded-lg bg-secondary p-4 space-y-2 text-sm">
      <p><strong>Student number:</strong> {claim.user.studentCode ?? "—"}</p>
      <p><strong>Name on record:</strong> {name}</p>
      <p><strong>Class:</strong> {claim.cohort.label}</p>
      <p><strong>Stream:</strong> {claim.cohort.combination.name}</p>
      <p><strong>School:</strong> {claim.cohort.school.name}</p>
      <p><strong>Academic year:</strong> {claim.cohort.academicYear}/{claim.cohort.academicYear + 1}</p>
    </div>
  );
}

function StepHeading({ step, name, claim }: { step: Step; name: string; claim: PendingClaim }) {
  if (step === "dispute") {
    return (
      <>
        <AlertCircle className="mx-auto h-12 w-12 text-destructive" />
        <CardTitle className="mt-2 text-center">This does not look right</CardTitle>
        <CardDescription className="text-center">
          Tell us what is wrong. Your teacher and the school admin will be notified.
        </CardDescription>
      </>
    );
  }
  if (step === "contact-email") {
    return (
      <>
        <Mail className="mx-auto h-12 w-12 text-success" />
        <CardTitle className="mt-2 text-center">Contact email (optional)</CardTitle>
        <CardDescription className="text-center">
          Add an optional contact email for account recovery. This is not used for signing in.
        </CardDescription>
      </>
    );
  }
  return (
    <>
      <CheckCircle className="mx-auto h-12 w-12 text-success" />
      <CardTitle className="mt-2 text-center">Confirm your identity</CardTitle>
      <CardDescription className="text-center">
        You are about to sign in as <strong>{name}</strong> in <strong>{claim.cohort.label}</strong>
        ({claim.cohort.combination.name}, {claim.cohort.school.name}, {claim.cohort.academicYear}/{claim.cohort.academicYear + 1}).
      </CardDescription>
    </>
  );
}

function DisputeStep({
  note,
  onNoteChange,
  onBack,
  onSubmit,
  pending,
}: {
  note: string;
  onNoteChange: (value: string) => void;
  onBack: () => void;
  onSubmit: () => void;
  pending: boolean;
}) {
  return (
    <div className="space-y-3">
      <textarea
        value={note}
        onChange={(event) => onNoteChange(event.target.value)}
        placeholder="e.g., the name does not match me, I never received this code"
        className="w-full min-h-[80px] rounded-md border border-input bg-background p-3 text-sm"
        rows={3}
      />
      <div className="flex gap-2">
        <Button variant="outline" onClick={onBack} disabled={pending}>
          Go back
        </Button>
        <Button variant="destructive" onClick={onSubmit} disabled={pending || !note.trim()}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Submit dispute"}
        </Button>
      </div>
    </div>
  );
}

function ContactEmailStep({
  email,
  error,
  pending,
  onEmailChange,
  onSkip,
  onSave,
}: {
  email: string;
  error: string;
  pending: boolean;
  onEmailChange: (value: string) => void;
  onSkip: () => void;
  onSave: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="contact-email">Contact email (optional)</Label>
        <div className="relative">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            id="contact-email"
            name="contactEmail"
            type="email"
            value={email}
            onChange={(event) => onEmailChange(event.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            className="pl-10"
            disabled={pending}
            aria-invalid={!!error}
            aria-describedby={error ? "email-error" : undefined}
          />
        </div>
        {error && <p id="email-error" className="text-sm text-destructive" role="alert">{error}</p>}
        <p className="text-xs text-muted-foreground">
          This email is not used for signing in. It helps with account recovery.
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={onSkip} disabled={pending}>
          <SkipForward className="mr-2 h-4 w-4" /> Skip
        </Button>
        <Button onClick={onSave} disabled={pending}>
          {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Save email"}
        </Button>
      </div>
    </div>
  );
}

/**
 * The first-login claim.
 *
 * A roster is written by a school, so the person signing in with a student
 * number has to confirm the name on the list is theirs. A mismatch is not an
 * error to argue about on the spot: it opens a dispute for the school's admin
 * and the student is signed out until it is resolved.
 */
export function WelcomeClaim() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const disputeParam = searchParams.get("dispute");

  const [claim, setClaim] = useState<PendingClaim | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<Step>(disputeParam ? "dispute" : "confirm");
  const [confirming, setConfirming] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [disputeNote, setDisputeNote] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [emailError, setEmailError] = useState("");

  useEffect(() => {
    let cancelled = false;

    fetchPendingClaim()
      .then((result) => {
        if (cancelled) return;
        if (result === "signed-out") router.replace("/login");
        else if (result === "none") router.replace("/dashboard");
        else setClaim(result);
      })
      .catch(() => {
        if (!cancelled) toast.error("Could not load claim information");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // The claim belongs to the signed-in student and does not change while the
    // page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function confirmClaim() {
    if (!claim) return;
    setConfirming(true);
    try {
      const res = await fetch("/api/auth/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: claim.id, action: "confirm" }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to confirm");
      toast.success("Identity confirmed");
      setStep("contact-email");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not confirm");
    } finally {
      setConfirming(false);
    }
  }

  async function disputeClaim() {
    if (!claim) return;
    setDisputing(true);
    try {
      const res = await fetch("/api/auth/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: claim.id, action: "dispute", note: disputeNote }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to file dispute");
      toast.success("Dispute recorded. Your teacher has been notified.");
      // The student must not keep using an account that is not theirs, so the
      // session ends here; the school admin releases the number from the roster.
      await fetch("/api/auth/session", { method: "DELETE" });
      router.push("/login?disputed=1");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not file dispute");
    } finally {
      setDisputing(false);
    }
  }

  async function saveContactEmail() {
    setEmailError("");
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      setEmailError("Enter a valid email address");
      return;
    }
    setSavingEmail(true);
    try {
      const res = await fetch("/api/auth/contact-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: contactEmail || null }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save email");
      toast.success("Contact email saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save email");
    } finally {
      setSavingEmail(false);
      router.push("/dashboard");
      router.refresh();
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!claim) return null;

  const name = claimName(claim);

  return (
    <Card className={step === "dispute" ? "border-destructive" : undefined}>
      <CardHeader>
        <StepHeading step={step} name={name} claim={claim} />
      </CardHeader>
      <CardContent className="space-y-4">
        {(step === "confirm" || step === "dispute") && <ClaimDetails claim={claim} name={name} />}
        {step === "confirm" && (
          <>
            <p className="text-sm text-muted-foreground text-center">
              If this is not you, do not confirm. Click &ldquo;This is not me&rdquo; to alert your teacher.
            </p>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={confirmClaim} disabled={confirming}>
                {confirming ? <Loader2 className="h-4 w-4 animate-spin" /> : "This is me"}
              </Button>
              <Button variant="destructive" className="flex-1" onClick={() => setStep("dispute")} disabled={confirming}>
                <XCircle className="mr-2 h-4 w-4" /> This is not me
              </Button>
            </div>
          </>
        )}
        {step === "dispute" && (
          <DisputeStep
            note={disputeNote}
            onNoteChange={setDisputeNote}
            onBack={() => setStep("confirm")}
            onSubmit={disputeClaim}
            pending={disputing}
          />
        )}
        {step === "contact-email" && (
          <ContactEmailStep
            email={contactEmail}
            error={emailError}
            pending={savingEmail}
            onEmailChange={(value) => { setContactEmail(value); setEmailError(""); }}
            onSkip={() => { router.push("/dashboard"); router.refresh(); }}
            onSave={saveContactEmail}
          />
        )}
      </CardContent>
    </Card>
  );
}
