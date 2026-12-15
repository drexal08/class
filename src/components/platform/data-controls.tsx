"use client";

import { useState } from "react";

import { DangerAction } from "@/components/platform/danger-action";
import {
  Panel,
  PanelHeader,
  PanelRow,
  PanelRows,
  PanelStats,
  PanelStat,
} from "@/components/ui/panel";
import {
  deleteAllAccountsAction,
  deleteAllClassesAction,
  deleteAllSchoolsAction,
  deleteAllStudentsAction,
  deleteAllTeachersAction,
  deleteSchoolAction,
  deleteSelectedTeachersAction,
} from "@/lib/actions/platform-data-actions";
import { deleteOrphanedFirebaseAccountsAction } from "@/lib/actions/orphan-accounts-action";
import type { PlatformCounts } from "@/lib/data/platform-types";
import { DELETION_PHRASES } from "@/lib/sdms/deletion-phrases";

/**
 * The platform data panel.
 *
 * Everything here is irreversible, so the panel is arranged by blast radius:
 * one row, one kind of removal, one phrase to type. The counts come from the
 * server, so what the panel promises to remove is what is actually there.
 */
export function DataControls({ counts }: { counts: PlatformCounts }) {
  const [schoolId, setSchoolId] = useState(counts.schoolRows[0]?.id ?? "");
  const [selected, setSelected] = useState<string[]>([]);

  const selectedSchool = counts.schoolRows.find((school) => school.id === schoolId);
  const chosenTeachers = counts.teacherRows.filter((teacher) =>
    selected.includes(teacher.id),
  );

  function toggleTeacher(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  }

  return (
    <div className="space-y-6">
      <PlatformTotals counts={counts} />
      <AccountRemovals counts={counts} />
      <OrphanedSignIns />
      <StructureRemovals
        counts={counts}
        schoolId={schoolId}
        onSchoolChange={setSchoolId}
        selectedSchoolName={selectedSchool?.name}
      />
      <ChosenTeachers
        teachers={counts.teacherRows}
        selected={selected}
        onToggle={toggleTeacher}
        chosenCount={chosenTeachers.length}
      />
    </div>
  );
}

/**
 * The sign-in accounts nobody claims.
 *
 * A cohort deletion that ran before the cleanup existed removed the roster
 * but left the Firebase account working, so a student could still sign in to
 * a class that was gone. Nothing in the database can see those accounts, so
 * this compares the Firebase project with the accounts the system knows and
 * closes the difference.
 */
function OrphanedSignIns() {
  return (
    <Panel>
      <PanelHeader
        title="Sign-in accounts with no owner"
        description="Firebase accounts that no account in the system claims."
      />
      <PanelRows>
        <PanelRow>
          <DangerAction
            action={deleteOrphanedFirebaseAccountsAction}
            phrase={DELETION_PHRASES.orphanAccounts}
            title="Close the orphaned sign-in accounts"
            description="Every Firebase account whose UID and email belong to no account in the system."
            impact="Only accounts that match nothing are closed. An account that matches by UID or by email is left alone, and your own account is never a candidate."
          />
        </PanelRow>
      </PanelRows>
    </Panel>
  );
}

/** What the platform holds right now. */
function PlatformTotals({ counts }: { counts: PlatformCounts }) {
  return (
    <Panel>
      <PanelHeader
        title="What is in the platform"
        description="Counted fresh each time this panel is opened."
      />
      <PanelStats>
        <PanelStat label="Accounts" value={counts.accounts} />
        <PanelStat label="Students" value={counts.students} />
        <PanelStat label="Teachers" value={counts.teachers} />
        <PanelStat label="Classes" value={counts.classes} />
        <PanelStat label="Cohorts" value={counts.cohorts} />
        <PanelStat label="Schools" value={counts.schools} />
      </PanelStats>
      <p className="px-4 py-3 text-xs text-muted-foreground">
        Of the {counts.students}{" "}
        {counts.students === 1 ? "student" : "students"}, {counts.placedStudents}{" "}
        {counts.placedStudents === 1 ? "is" : "are"} in a cohort and{" "}
        {counts.unplacedStudents}{" "}
        {counts.unplacedStudents === 1 ? "is" : "are"} not placed yet.
      </p>
      <p className="px-4 py-3 text-xs text-muted-foreground">
        Every removal below is permanent and is written to the platform audit
        log. Your own account and the other superuser accounts are never
        removed.
      </p>
    </Panel>
  );
}

/** The people: students, teachers, and both together. */
function AccountRemovals({ counts }: { counts: PlatformCounts }) {
  return (
    <Panel>
      <PanelHeader
        title="Accounts"
        description="People first: the accounts and everything hanging off them."
      />
      <PanelRows>
        <PanelRow>
          <DangerAction
            action={deleteAllStudentsAction}
            phrase={DELETION_PHRASES.students}
            title="All student accounts"
            description="Every student, with the cohorts, submissions, marks and attendance records attached to them."
            count={counts.students}
            impact="Sign-in accounts are closed as well, so these students cannot get back in."
          />
        </PanelRow>
        <PanelRow>
          <DangerAction
            action={deleteAllTeachersAction}
            phrase={DELETION_PHRASES.teachers}
            title="All teacher accounts"
            description="Every teacher in every school, with the classes they owned."
            count={counts.teachers}
            impact="A teacher owns their classes, so those classes and the work inside them go too. The attendance they marked stays, signed by the superuser."
          />
        </PanelRow>
        <PanelRow>
          <DangerAction
            action={deleteAllAccountsAction}
            phrase={DELETION_PHRASES.accounts}
            title="Every account except the superusers"
            description="All students and all teachers in one go."
            count={counts.accounts - counts.teachers}
            impact="The superuser accounts are kept: without one there is nobody left to restore anything."
          />
        </PanelRow>
      </PanelRows>
    </Panel>
  );
}

/** The structure: classes and schools, with the people still in them. */
function StructureRemovals({
  counts,
  schoolId,
  onSchoolChange,
  selectedSchoolName,
}: {
  counts: PlatformCounts;
  schoolId: string;
  onSchoolChange: (id: string) => void;
  selectedSchoolName: string | undefined;
}) {
  return (
    <Panel>
      <PanelHeader
        title="Classes and schools"
        description="The structure itself, without touching the people in it."
      />
      <PanelRows>
        <PanelRow>
          <DangerAction
            action={deleteAllClassesAction}
            phrase={DELETION_PHRASES.classes}
            title="All classes"
            description="Every class in the platform, with the assignments, submissions, marks and attendance inside them."
            count={counts.classes}
          />
        </PanelRow>
        <PanelRow>
          <DangerAction
            action={deleteAllSchoolsAction}
            phrase={DELETION_PHRASES.schools}
            title="All schools"
            description="Every school, with its teachers, cohorts, classes and students."
            count={counts.schools}
          />
        </PanelRow>
        <PanelRow>
          <DangerAction
            action={deleteSchoolAction}
            phrase={DELETION_PHRASES.school}
            title="One school"
            description="A single school, with everything inside it."
            count={selectedSchoolName ? 1 : 0}
            fields={
              <div className="max-w-sm">
                <label
                  htmlFor="school-to-delete"
                  className="text-xs text-muted-foreground"
                >
                  School
                </label>
                <select
                  id="school-to-delete"
                  name="schoolId"
                  value={schoolId}
                  onChange={(event) => onSchoolChange(event.target.value)}
                  className="mt-1 block w-full border border-input bg-card px-2 py-1.5 text-sm"
                >
                  {counts.schoolRows.map((school) => (
                    <option key={school.id} value={school.id}>
                      {school.name} — {school.students} students, {school.teachers}{" "}
                      teachers
                    </option>
                  ))}
                </select>
              </div>
            }
          />
        </PanelRow>
      </PanelRows>
    </Panel>
  );
}

/** A chosen handful of teachers rather than all of them. */
function ChosenTeachers({
  teachers,
  selected,
  onToggle,
  chosenCount,
}: {
  teachers: PlatformCounts["teacherRows"];
  selected: string[];
  onToggle: (id: string) => void;
  chosenCount: number;
}) {
  return (
    <Panel>
      <PanelHeader
        title="Chosen teachers"
        description="Tick the accounts to remove, then confirm below."
      />
      <PanelRow>
        {teachers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            There are no teacher accounts to choose from.
          </p>
        ) : null}

        <DangerAction
          action={deleteSelectedTeachersAction}
          phrase={DELETION_PHRASES.teachersSelected}
          title="Delete the chosen teachers"
          description="Only the accounts ticked above are removed."
          count={chosenCount}
          impact="Their classes go with them, and the attendance they marked stays, signed by the superuser."
          fields={
            teachers.length === 0 ? null : (
              <ul className="max-h-72 divide-y divide-border overflow-y-auto border border-border">
                {teachers.map((teacher) => (
                  <li key={teacher.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-secondary/50">
                      <input
                        type="checkbox"
                        name="userId"
                        value={teacher.id}
                        checked={selected.includes(teacher.id)}
                        onChange={() => onToggle(teacher.id)}
                        className="size-4 accent-slate-800"
                        aria-label={`Select ${teacher.name} for deletion`}
                      />
                      <span className="min-w-0 flex-1">
                        {teacher.name}
                        <span className="block truncate text-xs text-muted-foreground">
                          {teacher.email} · {teacher.classes} classes ·{" "}
                          {teacher.schools} schools
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )
          }
        />
      </PanelRow>
    </Panel>
  );
}
