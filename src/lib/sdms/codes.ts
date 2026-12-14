import { randomInt } from "node:crypto";

export type SchoolJoinCodeKind = "SCHOOL" | "COHORT" | "COURSE";

// No 0/O, 1/I/L: codes must survive printouts and phone screenshots.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const BODY_LENGTH = 8;

export function normalizeJoinCode(value: unknown): string {
  return String(value ?? "").trim().replace(/\s+/g, "").toUpperCase();
}

export function generateJoinCode(kind: SchoolJoinCodeKind): string {
  const prefix = kind === "SCHOOL" ? "SCH-" : "CLS-";
  let body = "";
  for (let index = 0; index < BODY_LENGTH; index += 1) {
    body += ALPHABET[randomInt(0, ALPHABET.length)];
  }
  return `${prefix}${body}`;
}

export function generateCourseCode(kind: "HOMEROOM" | "SUBJECT" | "STREAM"): string {
  const prefix = kind === "HOMEROOM" ? "HR-" : kind === "STREAM" ? "ST-" : "CL-";
  let body = "";
  for (let index = 0; index < BODY_LENGTH; index += 1) {
    body += ALPHABET[randomInt(0, ALPHABET.length)];
  }
  return `${prefix}${body}`;
}

export type JoinCodeTarget = "school" | "course";

/**
 * Which resolver a join code belongs to.
 *
 * School codes are the only reserved prefix. Every other code is looked up
 * against `Course.code`, which has had more than one shape: legacy
 * seven-character codes and the `CL-`/`ST-`/`HR-` codes minted by the SDMS
 * import and by code rotation. Deciding here — instead of listing accepted
 * prefixes — is what stops the join form rejecting a code the app itself
 * issued.
 */
export function classifyJoinCode(value: unknown): JoinCodeTarget | null {
  const code = normalizeJoinCode(value);
  if (!code) return null;
  return code.startsWith("SCH-") ? "school" : "course";
}
