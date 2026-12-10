/**
 * The phrases a destructive action asks for.
 *
 * They live outside the server-action files on purpose: a `"use server"`
 * module may only export async functions, and the interface needs the same
 * phrase the server checks.
 */

export const DELETION_PHRASES = {
  students: "DELETE ALL STUDENTS",
  teachers: "DELETE ALL TEACHERS",
  accounts: "DELETE ALL ACCOUNTS",
  classes: "DELETE ALL CLASSES",
  schools: "DELETE ALL SCHOOLS",
  school: "DELETE THIS SCHOOL",
  teachersSelected: "DELETE SELECTED TEACHERS",
  orphanAccounts: "DELETE ORPHAN ACCOUNTS",
} as const;

export const COHORT_DELETION_PHRASE = "DELETE THIS COHORT";
