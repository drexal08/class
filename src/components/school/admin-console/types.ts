/**
 * The school console's vocabulary.
 *
 * These are the shapes the console passes to its tabs. They are plain data
 * with no Prisma types in them, so a tab can be read on its own.
 */

export type AdminTab =
  | "teachers"
  | "cohorts"
  | "disputes"
  | "imports"
  | "curriculum"
  | "codes"
  | "terms"
  | "settings"
  | "promotion"
  | "report-cards";

export interface School {
  id: string;
  name: string;
  slug: string;
  isLegacy: boolean;
  disabledAt: Date | null;
  joinCodes: Array<{ code: string }>;
  requiresApproval: boolean;
}

export interface Cohort {
  id: string;
  label: string;
  grade: string;
  combination: { id: string; name: string };
  combinations: Combination[];
  academicYear: number;
  _count: { members: number; courses: number };
  joinCodes: Array<{ code: string }>;
}

/** One of the school's academic streams. */
export interface Combination {
  id: string;
  name: string;
  shortName: string;
  stream: string | null;
}

export interface Member {
  id: string;
  userId: string;
  role: "ADMIN" | "TEACHER";
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  assignedSubjects: string[];
  user: { displayName: string | null; email: string; studentCode: string | null };
}

export interface TermRecord {
  id: string;
  academicYear: string;
  name: string;
  startsOn: Date;
  endsOn: Date;
  isActive: boolean;
}

export interface DisputeRecord {
  id: string;
  code: string;
  note: string | null;
  createdAt: Date;
  member: {
    id: string;
    cohortId: string;
    cohort: {
      label: string;
      members: Array<{
        id: string;
        user: {
          studentCode: string | null;
          displayName: string | null;
          nameAsImported: string | null;
        };
      }>;
    };
    user: {
      studentCode: string | null;
      displayName: string | null;
      nameAsImported: string | null;
    };
  };
}
