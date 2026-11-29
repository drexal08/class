import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth/auth-form";
import { LogoLockup } from "@/components/brand/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { isDevAuthEnabledClient, isFirebaseClientConfigured } from "@/lib/env";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = {
  title: "Sign in",
  description: `Sign in to ${siteConfig.name} to reach your classes, assignments and grades.`,
  alternates: { canonical: "/login" },
};

export default function LoginPage() {
  return (
    <AuthLayout>
      <Suspense fallback={<FormSkeleton />}>
        <AuthForm
          mode="signin"
          firebaseEnabled={isFirebaseClientConfigured()}
          devEnabled={isDevAuthEnabledClient()}
        />
      </Suspense>
    </AuthLayout>
  );
}

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border bg-card">
        <div className="container-page flex h-16 items-center">
          <Link
            href="/"
            className="flex items-center rounded-md"
            aria-label={siteConfig.name}
          >
            <LogoLockup />
          </Link>
        </div>
      </header>

      <main id="main" className="flex flex-1 items-center justify-center px-4 py-12 sm:py-16">
        <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-card sm:p-8">
          {children}
        </div>
      </main>

      <footer className="border-t border-border bg-card">
        <div className="container-page py-4 text-center text-xs text-muted-foreground">
          {siteConfig.tagline}
        </div>
      </footer>
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className="w-full max-w-md space-y-4">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}
