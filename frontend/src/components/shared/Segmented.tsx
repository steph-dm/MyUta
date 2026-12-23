import { useId } from "react";
import { cn } from "@/lib/utils";

/** A few options side by side, one of them chosen; takes effect at once. */
export default function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly { value: T; label: string; lang?: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const name = `segmented-${useId()}`;
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "inline-flex items-center rounded-md border border-border bg-raised p-0.5 text-xs",
        className,
      )}
    >
      {options.map((o) => (
        <label key={o.value} className="cursor-pointer">
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="sr-only peer"
          />
          <span
            lang={o.lang}
            className={cn(
              "inline-flex items-center rounded-[5px] px-2 py-1 touch:min-h-11 touch:px-3 border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
              value === o.value
                ? "bg-[var(--k-primary-tint)] text-[var(--k-primary-light)] border-[var(--k-primary-ring)] font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}
