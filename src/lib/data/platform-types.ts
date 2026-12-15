export type PlatformSchoolRow = {
  id: string;
  name: string;
  slug: string;
  teachers: number;
  students: number;
  classes: number;
  cohorts: number;
};

export type PlatformTeacherRow = {
  id: string;
  name: string;
  email: string;
  classes: number;
  schools: number;
};

/** One school, with the shape the platform console reads it in. */
export type PlatformSchoolView = {
  id: string;
  name: string;
  slug: string;
  code: string | null;
  admins: string[];
  teacherCount: number;
  cohortCount: number;
  courseCount: number;
  studentCount: number;
  disabled: boolean;
  isLegacy: boolean;
};

/** The platform health, as reported by the health endpoint. */
export type PlatformHealth = {
  ok: boolean;
  reason?: string;
  services: {
    database: boolean;
    auth: boolean;
    storage: boolean;
    realtime: boolean;
  };
};

export type PlatformCounts = {
  accounts: number;
  students: number;
  teachers: number;
  classes: number;
  schools: number;
  cohorts: number;
  /**
   * Student accounts that are in no cohort and on no school's staff team.
   *
   * They are counted apart from the students: a student who belongs to a
   * cohort is placed, and one who does not is waiting for somebody to put
   * them somewhere.
   */
  unplacedStudents: number;
  /** Student accounts that are in a cohort. */
  placedStudents: number;
  schoolRows: PlatformSchoolRow[];
  teacherRows: PlatformTeacherRow[];
};

/**
 * One account, with enough context to tell whether it is a duplicate of
 * another one and, if the superuser merges them, what would move.
 */
export type PlatformUserRow = {
  id: string;
  email: string;
  displayName: string | null;
  role: string;
  platformRole: string;
  studentCode: string | null;
  authKind: string;
  createdAt: string;
  /** The sign-in identities attached to this account. */
  identities: string[];
  /** The verified addresses on those identities. */
  identityEmails: string[];
  /** The address the person gave so the account can be recovered. */
  contactEmail: string | null;
  /** The schools and cohorts this account belongs to. */
  schools: string[];
  cohorts: string[];
  /**
   * Whether the account belongs somewhere.
   *
   * A student in no cohort and on no school's staff team is "unplaced": they
   * can sign in, but every class list on their dashboard is empty.
   */
  placement: "placed" | "unplaced";
  enrollments: number;
  submissions: number;
  attendanceRecords: number;
  gradeScores: number;
  ownedCourses: number;
};

/** One committed workbook import, across every cohort on the platform. */
export type PlatformImportRow = {
  id: string;
  fileName: string;
  school: string;
  cohort: string;
  rows: number;
  created: number;
  updated: number;
  skipped: number;
  errorCount: number;
  passwordPolicy: string;
  importedBy: string | null;
  createdAt: string;
};

/** One audit event, with the actor and school resolved for reading. */
export type PlatformAuditRow = {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  actor: string | null;
  school: string | null;
  createdAt: string;
};
