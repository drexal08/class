import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { WelcomeClaim } from "@/components/auth/welcome-claim";
import { LogoLockup } from "@/components/brand/logo";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Confirm your identity",
  description: "Confirm the name your school has for you.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * The first-login claim.
 *
 * This page sits outside the signed-in app group on purpose. The group layout
 * sends an unclaimed student here, so a page inside it would redirect to
 * itself for ever — the student would never see the question.
 */
export default function WelcomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border bg-card">
        <div className="container-page flex h-16 items-center">
          <Link
            href="/"
            className="flex items-center rounded-md"
            aria-label="LMS Core"
          >
            <LogoLockup />
          </Link>
        </div>
      </header>

      <main id="main" className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <Suspense fallback={<Skeleton className="h-80 w-full" />}>
            <WelcomeClaim />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
