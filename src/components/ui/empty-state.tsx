"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode | {
    label: string;
    onClick: () => void;
    variant?: "default" | "outline" | "secondary";
  };
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        "p-8 sm:p-12",
        "rounded-lg border border-border",
        "bg-card",
        className
      )}
      role="status"
      aria-live="polite"
    >
      {icon && (
        <div className="mb-4 inline-flex shrink-0 items-center justify-center rounded-full bg-muted p-3 text-muted-foreground">
          {icon}
        </div>
      )}

      <h3 className="text-lg font-semibold tracking-tight mb-2">{title}</h3>

      {description && (
        <p className="mt-2 text-sm text-muted-foreground max-w-sm mx-auto">
          {description}
        </p>
      )}

      {action && (
        <div className="mt-6">
          {typeof action === "object" && "label" in action ? (
            <Button variant={action.variant || "default"} onClick={action.onClick}>
              {action.label}
            </Button>
          ) : (
            action
          )}
        </div>
      )}
    </div>
  );
}

export interface EmptyStateCardProps extends EmptyStateProps {
  variant?: "default" | "bordered" | "elevated";
}

export function EmptyStateCard({
  icon,
  title,
  description,
  action,
  variant = "bordered",
  className,
}: EmptyStateCardProps) {
  const variants = {
    default: "p-6 sm:p-8",
    bordered: "p-6 sm:p-8 border border-border bg-card",
    elevated: "p-6 sm:p-8 bg-card shadow-float border border-border",
  };

  return (
    <div className={`rounded-lg ${variants[variant]}`} role="status" aria-live="polite">
      <div className="text-center">
        {icon && (
          <div className="mb-4 inline-flex shrink-0 items-center justify-center rounded-full bg-muted p-3 text-muted-foreground mx-auto">
            {icon}
          </div>
        )}

        <h3 className="text-lg font-semibold tracking-tight mb-2">{title}</h3>

        {description && (
          <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-4">
            {description}
          </p>
        )}

        {action && (
          <div className="mt-4">
            {typeof action === "object" && "label" in action ? (
              <Button variant={action.variant || "default"} onClick={action.onClick}>
                {action.label}
              </Button>
            ) : (
              action
            )}
          </div>
        )}
      </div>
    </div>
  );
}