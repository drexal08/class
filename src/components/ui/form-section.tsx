"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface FormSectionProps {
  legend: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

export function FormSection({ legend, description, children, className }: FormSectionProps) {
  const fieldsetId = React.useId();
  const descriptionId = description ? `${fieldsetId}-description` : undefined;

  return (
    <fieldset
      id={fieldsetId}
      className={cn("space-y-4", className)}
      aria-describedby={description ? undefined : undefined}
    >
      <legend className="text-sm font-semibold tracking-tight mb-2">
        {legend}
      </legend>
      {description && (
        <p id={`${fieldsetId}-description`} className="text-sm text-muted-foreground mb-4">
          {description}
        </p>
      )}
      <div>{children}</div>
    </fieldset>
  );
}

export interface FormFieldGroupProps {
  label: string;
  description?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function FormFieldGroup({ label, description, error, required, children, className }: FormFieldGroupProps) {
  const labelId = React.useId();
  const errorId = error ? `${labelId}-error` : undefined;
  const descriptionId = description ? `${labelId}-description` : undefined;

  const ariaDescribedBy = [descriptionId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={labelId} className="block text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
        {label}
        {required && <span className="text-destructive ml-1" aria-hidden="true">*</span>}
      </label>

      {error && (
        <p id={errorId} className="text-sm text-destructive" role="alert" aria-live="polite">
          {error}
        </p>
      )}

      {description && !error && (
        <p id={descriptionId} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}

      <div id={labelId} aria-describedby={ariaDescribedBy}>
        {children}
      </div>
    </div>
  );
}