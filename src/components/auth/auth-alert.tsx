import { AlertCircle } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The red box the sign-in and sign-up forms use for anything that went
 * wrong. It sits directly under the heading, so it reads as the answer to
 * what the person just tried to do.
 */
export function AuthAlert({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "mb-5 flex items-start gap-2 rounded-md border border-danger/20 bg-danger-muted px-3 py-2.5 text-sm text-danger",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/** The alert with the warning icon already in it. */
export function AuthError({ message }: { message: string }) {
  return (
    <AuthAlert role="alert">
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </AuthAlert>
  );
}
