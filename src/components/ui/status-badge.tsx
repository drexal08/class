"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, XCircle, AlertCircle, Clock, Loader2, CircleDot } from "lucide-react";

export type StatusType = "success" | "warning" | "danger" | "info" | "pending" | "neutral";

export interface StatusBadgeProps {
  status: StatusType;
  label?: string;
  showIcon?: boolean;
  className?: string;
}

const statusConfig: Record<StatusType, { variant: "default" | "secondary" | "outline" | "success" | "warning" | "info" | "danger"; icon: React.ReactNode; label: string }> = {
  success: {
    variant: "success",
    icon: <CheckCircle2 className="h-3 w-3" />,
    label: "Success",
  },
  warning: {
    variant: "warning",
    icon: <AlertCircle className="h-3 w-3" />,
    label: "Warning",
  },
  danger: {
    variant: "danger",
    icon: <XCircle className="h-3 w-3" />,
    label: "Error",
  },
  info: {
    variant: "info",
    icon: <CircleDot className="h-3 w-3" />,
    label: "Info",
  },
  pending: {
    variant: "secondary",
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
    label: "Pending",
  },
  neutral: {
    variant: "outline",
    icon: <CircleDot className="h-3 w-3" />,
    label: "Neutral",
  },
};

export function StatusBadge({ status, label, showIcon = true, className }: StatusBadgeProps) {
  const config = statusConfig[status];

  return (
    <Badge variant={config.variant} className={cn("gap-1.5", className)}>
      {showIcon && config.icon}
      <span>{label ?? config.label}</span>
    </Badge>
  );
}

export interface StatusIndicatorProps {
  status: StatusType;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function StatusIndicator({ status, size = "md", className }: StatusIndicatorProps) {
  const config = statusConfig[status];
  const sizes = {
    sm: "h-1.5 w-1.5",
    md: "h-2.5 w-2.5",
    lg: "h-3 w-3",
  };

  return (
    <span
      className={cn(
        "inline-flex shrink-0 rounded-full",
        sizes[size],
        className
      )}
      style={{ backgroundColor: getStatusColor(status) }}
      aria-label={config.label}
      title={config.label}
    />
  );
}

function getStatusColor(status: StatusType): string {
  switch (status) {
    case "success":
      return "#16a34a"; // green-600
    case "warning":
      return "#ca8a04"; // yellow-600
    case "danger":
      return "#ef4444"; // red-500
    case "info":
      return "#0d9488"; // teal-600
    case "pending":
      return "#ca8a04"; // yellow-600
    case "neutral":
    default:
      return "#71717a"; // zinc-500
  }
}

export interface StatusDotProps extends StatusIndicatorProps {
  label?: string;
}

export function StatusDot({ status, size = "md", label, className }: StatusDotProps) {
  const config = statusConfig[status];
  const sizes = {
    sm: "h-1.5 w-1.5 text-xs",
    md: "h-2.5 w-2.5 text-sm",
    lg: "h-3 w-3 text-base",
  };

  return (
    <span className="inline-flex items-center gap-1.5" aria-label={label ?? config.label}>
      <span
        className={cn(
          "inline-flex shrink-0 rounded-full",
          sizes[size],
          className
        )}
        style={{ backgroundColor: getStatusColor(status) }}
        aria-hidden="true"
      />
      {label && <span className="text-sm font-medium">{label}</span>}
    </span>
  );
}