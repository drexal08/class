"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { ChevronRight } from "lucide-react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

const breadcrumbVariants = cva(
  "flex items-center gap-1.5 text-sm",
  {
    variants: {
      size: {
        default: "gap-1.5",
        sm: "gap-1",
        lg: "gap-2",
      },
    },
    defaultVariants: {
      size: "default",
    }
  }
);

export interface BreadcrumbProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: "sm" | "default" | "lg";
}

export function Breadcrumb({ className, size = "default", ...props }: BreadcrumbProps) {
  return <nav className={cn(breadcrumbVariants({ size }), className)} aria-label="Breadcrumb" {...props} />;
}

export interface BreadcrumbListProps extends React.HTMLAttributes<HTMLOListElement> {}

export function BreadcrumbList({ className, ...props }: BreadcrumbListProps) {
  return <ol className={cn("flex flex-wrap items-center gap-1.5", className)} {...props} />;
}

export interface BreadcrumbItemProps extends React.HTMLAttributes<HTMLLIElement> {}

export function BreadcrumbItem({ className, ...props }: BreadcrumbItemProps) {
  return <li className={cn("flex items-center gap-1.5", className)} {...props} />;
}

export interface BreadcrumbLinkProps extends React.ComponentProps<"a"> {
  asChild?: boolean;
  disabled?: boolean;
}

export function BreadcrumbLink({
  className,
  asChild = false,
  ...props
}: BreadcrumbLinkProps) {
  const Comp = asChild ? Slot : "a";
  return (
    <Comp
      className={cn(
        "transition-colors hover:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "text-sm font-medium text-muted-foreground transition-colors",
        props.disabled && "pointer-events-none opacity-50"
      )}
      {...props}
    />
  );
}

export interface BreadcrumbPageProps extends React.HTMLAttributes<HTMLSpanElement> {}

export function BreadcrumbPage({ className, ...props }: BreadcrumbPageProps) {
  return <span className={cn("text-sm font-medium text-foreground truncate", className)} {...props} />;
}

export interface BreadcrumbSeparatorProps extends React.HTMLAttributes<HTMLSpanElement> {}

export function BreadcrumbSeparator({ className, children = <ChevronRight className="h-3.5 w-3.5" />, ...props }: BreadcrumbSeparatorProps) {
  return <span className={cn("flex h-5 w-3.5 shrink-0 items-center justify-center text-muted-foreground", className)} aria-hidden="true" {...props}>{children}</span>;
}