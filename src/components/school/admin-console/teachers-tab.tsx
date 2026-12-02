"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Copy, KeyRound } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelEmpty, PanelHeader, PanelRowLine } from "@/components/ui/panel";
import {
  ensureSchoolJoinCodeAction,
  promoteSchoolTeacherAction,
  reviewTeacherJoinAction,
} from "@/lib/actions/school-admin-actions";

import type { Member } from "./types";

/**
 * The staff of the school.
 *
 * A teacher joins with the school code and waits here until an admin approves
 * them. An active teacher can be promoted to admin, which is what lets them
 * open this console in the first place.
 */
export function TeachersTab({
  schoolId,
  members,
  requiresApproval,
  schoolCode,
}: {
  schoolId: string;
  members: Member[];
  requiresApproval: boolean;
  schoolCode: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function shareCode() {
    if (schoolCode) {
      void navigator.clipboard
        .writeText(schoolCode)
        .then(() => toast.success("School invite code copied"))
        .catch(() => toast.error("Could not copy the school invite code"));
      return;
    }
    startTransition(async () => {
      const result = await ensureSchoolJoinCodeAction(schoolId);
      if (result.error) toast.error(result.error);
      else {
        toast.success("School invite code is ready");
        router.refresh();
      }
    });
  }

  function review(memberId: string, decision: "ACTIVE" | "REJECTED") {
    startTransition(async () => {
      const result = await reviewTeacherJoinAction(schoolId, memberId, decision);
      if (result.error) toast.error(result.error);
      else toast.success(decision === "ACTIVE" ? "Teacher approved" : "Request rejected");
      router.refresh();
    });
  }

  function promote(memberId: string) {
    startTransition(async () => {
      const result = await promoteSchoolTeacherAction(schoolId, memberId);
      if (result.error) toast.error(result.error);
      else toast.success("Teacher promoted to admin");
      router.refresh();
    });
  }

  return (
    <Panel>
      <PanelHeader
        title="Staff"
        description="Teachers join with the school code. Pending requests require approval, and active teachers can be promoted to admin."
        actions={
          <Badge variant={requiresApproval ? "success" : "secondary"}>
            {requiresApproval ? "Approval required" : "Auto-approve"}
          </Badge>
        }
      />
      <PanelBody>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-secondary/30 p-4">
          <div>
            <p className="text-sm font-medium">Invite colleagues</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Teachers can use this code to request access to your school.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <code className="rounded border border-border bg-card px-2 py-1 font-mono text-sm">
              {schoolCode ?? "Not set"}
            </code>
            <Button variant="outline" size="sm" disabled={pending} onClick={shareCode}>
              {schoolCode ? <Copy aria-hidden /> : <KeyRound aria-hidden />}
              {schoolCode ? "Copy invite code" : "Create invite code"}
            </Button>
          </div>
        </div>
        {members.map((member: Member) => (
          <PanelRowLine key={member.id}>
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-medium">
                {member.user.displayName?.[0]?.toUpperCase() ||
                  member.user.email[0].toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {member.user.displayName || member.user.email}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {member.user.email}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  member.status === "ACTIVE"
                    ? "success"
                    : member.status === "PENDING"
                      ? "warning"
                      : "secondary"
                }
              >
                {member.status}
              </Badge>
              <Badge variant={member.role === "ADMIN" ? "default" : "outline"}>
                {member.role}
              </Badge>
              {member.status === "PENDING" && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() => review(member.id, "ACTIVE")}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={pending}
                    onClick={() => review(member.id, "REJECTED")}
                  >
                    Reject
                  </Button>
                </div>
              )}
              {member.status === "ACTIVE" && member.role === "TEACHER" && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => promote(member.id)}
                >
                  Promote to Admin
                </Button>
              )}
            </div>
          </PanelRowLine>
        ))}
        {members.length === 0 && (
          <PanelEmpty>
            No teachers yet. Share the school code to invite teachers.
          </PanelEmpty>
        )}
      </PanelBody>
    </Panel>
  );
}
