import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-md bg-[var(--k-raised)] border border-border/50",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
