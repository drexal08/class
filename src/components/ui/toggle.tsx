"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface ToggleProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  pressed?: boolean;
  onPressedChange?: (pressed: boolean) => void;
  variant?: "default" | "outline" | "ghost";
  size?: "default" | "sm" | "lg" | "icon";
}

export function Toggle({
  className,
  pressed,
  onPressedChange,
  variant = "default",
  size = "default",
  children,
  ...props
}: ToggleProps) {
  const isPressed = pressed ?? false;

  const handleClick = () => {
    onPressedChange?.(!isPressed);
  };

  return (
    <Button
      type="button"
      role="switch"
      aria-checked={isPressed}
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "disabled:pointer-events-none disabled:opacity-50",
        "data-[state=on]:bg-primary data-[state=on]:text-primary-foreground",
        "data-[state=off]:bg-muted data-[state=off]:text-muted-foreground",
        "hover:data-[state=off]:bg-muted/80",
        "focus-visible:ring-offset-2",
        {
          "h-9 px-3": size === "default",
          "h-8 px-2 text-xs": size === "sm",
          "h-10 px-4 text-base": size === "lg",
          "h-9 w-9": size === "icon",
        },
        variant === "outline" && "border border-input bg-transparent",
        variant === "ghost" && "bg-transparent hover:bg-muted",
        className
      )}
      data-state={isPressed ? "on" : "off"}
      onClick={handleClick}
      {...props}
    >
      {children}
    </Button>
  );
}

export interface ToggleGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: string[];
  onValueChange?: (value: string[]) => void;
  type?: "single" | "multiple";
  orientation?: "horizontal" | "vertical";
}

export interface ToggleGroupItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  disabled?: boolean;
}

export const ToggleGroupContext = React.createContext<{
  value: string[];
  onValueChange?: (value: string[]) => void;
  type: "single" | "multiple";
  orientation: "horizontal" | "vertical";
} | null>(null);

export function ToggleGroup({
  className,
  value,
  onValueChange,
  type = "multiple",
  orientation = "horizontal",
  children,
  ...props
}: ToggleGroupProps) {
  const contextValue = React.useMemo(
    () => ({ value: value ?? [], onValueChange, type, orientation }),
    [value, onValueChange, type, orientation]
  );

  return (
    <ToggleGroupContext.Provider value={contextValue}>
      <div
        className={cn("flex items-center gap-1", "data-[orientation=vertical]:flex-col", className)}
        role="group"
        aria-label={props["aria-label"]}
        {...props}
      >
        {children}
      </div>
    </ToggleGroupContext.Provider>
  );
}

export function ToggleGroupItem({
  className,
  value,
  disabled,
  children,
  ...props
}: ToggleGroupItemProps) {
  const context = React.useContext(ToggleGroupContext);
  const isPressed = context?.value?.includes(value) ?? false;

  const handleClick = () => {
    if (disabled) return;
    if (context?.type === "single") {
      context?.onValueChange?.([value]);
    } else {
      const newValue = context?.value?.includes(value)
        ? context.value.filter((v) => v !== value)
        : [...(context?.value ?? []), value];
      context?.onValueChange?.(newValue);
    }
  };

  return (
    <Button
      type="button"
      role="switch"
      aria-checked={context?.value?.includes(value) ?? false}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "disabled:pointer-events-none disabled:opacity-50",
        "data-[state=on]:bg-primary data-[state=on]:text-primary-foreground",
        "data-[state=off]:bg-muted data-[state=off]:text-muted-foreground",
        "hover:data-[state=off]:bg-muted/80",
        "focus-visible:ring-offset-2",
        "h-9 px-3",
        className
      )}
      data-state={context?.value?.includes(value) ? "on" : "off"}
      onClick={handleClick}
      value={value}
      {...props}
    >
      {children}
    </Button>
  );
}