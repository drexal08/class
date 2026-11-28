"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

export interface BadgeGroupProps {
  children: React.ReactNode;
  className?: string;
  spacing?: "sm" | "md" | "lg";
}

export function BadgeGroup({ children, className, spacing = "sm" }: BadgeGroupProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center",
        {
          "gap-1": spacing === "sm",
          "gap-2": spacing === "md",
          "gap-3": spacing === "lg",
        },
        className
      )}
      role="group"
      aria-label="Badge group"
    >
      {React.Children.map(children, (child) =>
        React.isValidElement(child)
          ? React.cloneElement(child, { className: cn((child.props as Record<string, unknown>).className as string | undefined) } as React.Attributes & { className?: string })
          : child
      )}
    </div>
  );
}

export interface BadgeGroupItemProps extends React.ComponentPropsWithoutRef<"span"> {
  variant?: "default" | "secondary" | "danger" | "outline" | "success" | "warning" | "info";
}

export function BadgeGroupItem({ variant = "default", className, children, ...props }: BadgeGroupItemProps) {
  return (
    <Badge variant={variant} className={cn("shrink-0", className)} {...props}>
      {children}
    </Badge>
  );
}