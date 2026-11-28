"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface ProgressRingProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
  showValue?: boolean;
  variant?: "default" | "success" | "warning" | "danger";
}

export function ProgressRing({
  value,
  max = 100,
  size = 64,
  strokeWidth = 4,
  className,
  showValue = true,
  variant = "default",
}: ProgressRingProps) {
  const percentage = Math.min(Math.max((value / max) * 100, 0), 100);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  const colorClasses = {
    default: "text-primary",
    success: "text-success",
    warning: "text-warning",
    danger: "text-destructive",
  };

  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="transform -rotate-90">
        <circle
          className="text-muted"
          strokeWidth={strokeWidth}
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
        />
        <circle
          className={cn(
            "transition-all duration-500 ease-out",
            "stroke-current",
            variant === "default" && "text-primary",
            variant === "success" && "text-success",
            variant === "warning" && "text-warning",
            variant === "danger" && "text-destructive"
          )}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
          style={{ strokeDasharray: circumference, strokeDashoffset: offset }}
        />
      </svg>

      {showValue && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-sm font-semibold text-foreground">
            {Math.round(percentage)}%
          </span>
        </div>
      )}
    </div>
  );
}

export interface ProgressRingWithLabelProps extends Omit<ProgressRingProps, "showValue"> {
  label: string;
  description?: string;
}

export function ProgressRingWithLabel({
  label,
  description,
  className,
  ...props
}: ProgressRingWithLabelProps) {
  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      <ProgressRing {...props} />
      <div className="text-center">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
      </div>
    </div>
  );
}

export interface ProgressRingGroupProps {
  items: Array<ProgressRingWithLabelProps & { key: string }>;
  className?: string;
  columns?: number;
}

export function ProgressRingGroup({ items, className, columns = 3 }: ProgressRingGroupProps) {
  return (
    <div className={cn("grid gap-4", `grid-cols-${columns}`, className)}>
      {items.map((item) => {
        const { key, ...rest } = item;
        return <ProgressRingWithLabel key={key} {...rest} />;
      })}
    </div>
  );
}