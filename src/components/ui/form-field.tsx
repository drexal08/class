"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface FormFieldProps {
  label: string;
  description?: string;
  error?: string;
  required?: boolean;
  type?: "text" | "email" | "password" | "number" | "tel" | "url";
  textarea?: boolean;
  select?: boolean;
  options?: { value: string; label: string }[];
  placeholder?: string;
  value?: string;
  onChange?: React.ChangeEventHandler<HTMLInputElement> | React.ChangeEventHandler<HTMLTextAreaElement> | React.ChangeEventHandler<HTMLSelectElement> | ((value: string) => void);
  onBlur?: React.FocusEventHandler<HTMLInputElement> | React.FocusEventHandler<HTMLTextAreaElement> | React.FocusEventHandler<HTMLSelectElement>;
  onFocus?: React.FocusEventHandler<HTMLInputElement> | React.FocusEventHandler<HTMLTextAreaElement> | React.FocusEventHandler<HTMLSelectElement>;
  className?: string;
  disabled?: boolean;
  readOnly?: boolean;
  name?: string;
  autoComplete?: string;
  autoCapitalize?: string;
  id?: string;
  icon?: React.ReactNode;
}

export function FormField({
  label,
  description,
  error,
  required,
  type = "text",
  textarea = false,
  select = false,
  options = [],
  placeholder,
  value,
  onChange,
  onBlur,
  onFocus,
  className,
  disabled,
  readOnly,
  name,
  autoComplete,
  autoCapitalize,
  id,
  icon,
}: FormFieldProps) {
  const fieldId = id || label.toLowerCase().replace(/\s+/g, "-");
  const errorId = error ? `${fieldId}-error` : undefined;
  const descriptionId = description ? `${fieldId}-description` : undefined;

  const ariaDescribedBy = [
    descriptionId,
    errorId,
  ].filter(Boolean).join(" ") || undefined;

  const customClassName = className;

  const renderInput = () => {
    const hasIcon = !!icon;
    if (textarea) {
      return (
        <div className={cn("relative", hasIcon && "pl-10")}>
          {hasIcon && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              {icon}
            </div>
          )}
          <Textarea
            id={fieldId}
            className={cn(
              "peer",
              error && "border-destructive focus-visible:ring-destructive",
              className
            )}
            required={required}
            aria-invalid={error ? "true" : "false"}
            aria-describedby={ariaDescribedBy}
            value={value}
            onChange={onChange as React.ChangeEventHandler<HTMLTextAreaElement>}
            onBlur={onBlur as React.FocusEventHandler<HTMLTextAreaElement>}
            onFocus={onFocus as React.FocusEventHandler<HTMLTextAreaElement>}
            disabled={disabled}
            placeholder={placeholder}
            name={name}
            readOnly={readOnly}
          />
        </div>
      );
    }
    if (select) {
      return (
        <div className={cn("relative", hasIcon && "pl-10")}>
          {hasIcon && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              {icon}
            </div>
          )}
          <select
            id={id || fieldId}
            className={cn(
              "peer w-full",
              error && "border-destructive focus-visible:ring-destructive",
              className
            )}
            required={required}
            aria-invalid={error ? "true" : "false"}
            aria-describedby={ariaDescribedBy}
            value={value ?? ""}
            onChange={onChange as React.ChangeEventHandler<HTMLSelectElement>}
            onBlur={onBlur as React.FocusEventHandler<HTMLSelectElement>}
            onFocus={onFocus as React.FocusEventHandler<HTMLSelectElement>}
            disabled={disabled}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      );
    }
    return (
      <div className={cn("relative", hasIcon && "pl-10")}>
        {hasIcon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
            {icon}
          </div>
        )}
        <Input
          id={id}
          type={type}
          className={cn(
            "peer",
            error && "border-destructive focus-visible:ring-destructive",
            className
          )}
          required={required}
          aria-invalid={error ? "true" : "false"}
          aria-describedby={ariaDescribedBy}
          value={value}
          onChange={onChange as React.ChangeEventHandler<HTMLInputElement>}
          onBlur={onBlur as React.FocusEventHandler<HTMLInputElement>}
          onFocus={onFocus as React.FocusEventHandler<HTMLInputElement>}
          disabled={disabled}
          placeholder={placeholder}
          name={name}
          readOnly={readOnly}
          autoCapitalize={autoCapitalize}
        />
      </div>
    );
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={fieldId} className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
        {label}
        {required && <span className="text-danger ml-1" aria-hidden="true">*</span>}
      </Label>

      <div className="relative">
        {renderInput()}

        {error && (
          <div
            id={errorId}
            className="absolute -bottom-5 left-0 text-xs text-destructive"
            role="alert"
            aria-live="polite"
          >
            {error}
          </div>
        )}
      </div>

      {description && !error && (
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {description}
        </p>
      )}
    </div>
  );
}

function BaseInput({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn("w-full", className)} {...props} />;
}

function BaseTextarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea className={cn("w-full min-h-[80px] resize-y", className)} {...props} />
  );
}

function SelectComponent({
  id,
  options,
  placeholder,
  value,
  onChange,
  disabled,
  required,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: {
  id: string;
  options: { value: string; label: string }[];
  placeholder?: string;
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  "aria-invalid"?: "true" | "false";
  "aria-describedby"?: string;
}) {
  return (
    <Select onValueChange={onChange} value={value} required={required} disabled={disabled}>
      <SelectTrigger
        id={id}
        className="w-full"
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        aria-required={required}
        disabled={disabled}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {placeholder && (
          <SelectItem value="" disabled>
            {placeholder}
          </SelectItem>
        )}
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}