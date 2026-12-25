import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * In a focused number field the browser takes the wheel as "one step up or down": the value
 * changes and the form stays where it is. It leaves a read-only field alone and scrolls, so
 * the field is read-only until the browser has dealt with this event. The focus stays.
 */
function scrollInsteadOfStepping(field: HTMLInputElement) {
  if (field.type !== "number" || field.readOnly) return;
  field.readOnly = true;
  setTimeout(() => {
    field.readOnly = false;
  });
}

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, onWheel, ...props }, ref) => (
    <input
      type={type}
      className={cn(
        "flex h-9 touch:h-11 w-full rounded-md border border-[var(--k-border-control)] bg-[var(--k-control)] px-3 py-1.5 text-base text-foreground ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground hover:border-[var(--k-border-control-hover)] focus-visible:outline-none focus-visible:border-[var(--k-primary)] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className,
      )}
      ref={ref}
      onWheel={(e) => {
        onWheel?.(e);
        scrollInsteadOfStepping(e.currentTarget);
      }}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export { Input };
