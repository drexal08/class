/**
 * The rules the sign-in and sign-up forms apply to what was typed.
 *
 * They live here, apart from the Firebase calls, because they are the part
 * that decides what a person is told. A rule that is only ever read inside a
 * network function is a rule nobody can check.
 */

export type Role = "TEACHER" | "STUDENT";

export type Credentials = {
  email: string;
  password: string;
};

export type SignUpCredentials = Credentials & {
  displayName: string;
  role: Role;
};

/** A rejected form, with the sentence to show. */
export type Rejected = { error: string };

export function readSignIn(formData: FormData): Credentials | Rejected {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Enter your email and password" };
  }
  return { email, password };
}

/**
 * A teacher account.
 *
 * Students do not sign up here: their account is made by the school's roster
 * and they sign in with their student number, so a student role is not
 * something the form offers.
 */
export function readSignUp(formData: FormData): SignUpCredentials | Rejected {
  const displayName = String(formData.get("displayName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "") as Role;

  if (displayName.length < 2) {
    return { error: "Enter your full name" };
  }
  if (!email) {
    return { error: "Enter your email address" };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters" };
  }
  if (role !== "TEACHER" && role !== "STUDENT") {
    return { error: "Choose whether you are a teacher or a student" };
  }
  return { displayName, email, password, role };
}

/** Reads the role of a development sign-in, which may leave it out. */
export function readRole(formData: FormData): Role | undefined {
  const role = String(formData.get("role") ?? "") as Role;
  return role === "TEACHER" || role === "STUDENT" ? role : undefined;
}
