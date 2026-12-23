import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium touch:min-h-11 touch:min-w-11 ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border border-transparent bg-[var(--k-primary)] text-[var(--k-primary-ink)] hover:bg-[var(--k-primary-hover)] active:bg-[var(--k-primary-down)]",
        destructive:
          "border border-transparent bg-[var(--k-danger-strong)] text-white hover:bg-[var(--k-danger-hover)] active:bg-[var(--k-danger-down)]",
        outline:
          "border border-[var(--k-border-control)] bg-[var(--k-control)] text-foreground hover:bg-[var(--k-surface-4)] hover:border-[var(--k-border-control-hover)]",
        secondary:
          "border border-border bg-[var(--k-raised)] text-foreground hover:bg-[var(--k-surface-4)]",
        ghost: "text-muted-foreground hover:bg-[var(--k-raised)] hover:text-foreground",
        // on, chosen or playing: tinted, because solid colour means "do this"
        selected:
          "border border-[var(--k-primary-ring)] bg-[var(--k-primary-tint)] text-[var(--k-primary-light)] hover:border-[var(--k-primary-light)]",
        link: "text-[var(--k-primary-light)] underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-3.5 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-md px-6",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
