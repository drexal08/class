"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

export interface ToolbarProps {
  children: React.ReactNode;
  className?: string;
}

export function Toolbar({ children, className }: ToolbarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2",
        "px-4 py-3",
        "border-b border-border",
        "bg-background",
        className
      )}
      role="toolbar"
      aria-label="Actions"
    >
      {children}
    </div>
  );
}

export interface ToolbarGroupProps {
  children: React.ReactNode;
  className?: string;
}

export function ToolbarGroup({ children, className }: ToolbarGroupProps) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      {children}
    </div>
  );
}

export interface ToolbarSeparatorProps extends React.ComponentProps<typeof Separator> {
  className?: string;
}

export function ToolbarSeparator({ className, ...props }: ToolbarSeparatorProps) {
  return <Separator className={cn("h-6 mx-2", className)} {...props} />;
}

export interface ToolbarItemProps {
  children: React.ReactNode;
  className?: string;
}

export function ToolbarItem({ children, className }: ToolbarItemProps) {
  return <div className={cn("flex items-center gap-2", className)}>{children}</div>;
}