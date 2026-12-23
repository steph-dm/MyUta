import { useEffect } from "react";
import { cn } from "@/lib/utils";

export interface DialogNotice {
  tone: "done" | "error";
  text: string;
}

/**
 * A short message about an open dialog, as a line above its buttons: it takes its own space and
 * cannot cover them. A confirmation goes after five seconds, an error stays until the next try.
 */
export default function DialogMessage({
  notice,
  onDone,
  className,
}: {
  notice: DialogNotice | null;
  onDone?: () => void;
  className?: string;
}) {
  useEffect(() => {
    if (notice?.tone !== "done" || !onDone) return;
    const timer = window.setTimeout(onDone, 5000);
    return () => window.clearTimeout(timer);
  }, [notice, onDone]);
  const box = "rounded-md border px-3 py-2 text-sm";
  return (
    <>
      {notice?.tone === "error" && (
        <p
          role="alert"
          className={cn(
            box,
            "border-[var(--k-danger-ring)] bg-[var(--k-danger-bg)] text-[var(--k-danger-light)]",
            className,
          )}
        >
          {notice.text}
        </p>
      )}
      {/* there before its text, or screen readers miss it */}
      <div role="status">
        {notice?.tone === "done" && (
          <p
            className={cn(
              box,
              "border-[var(--k-known-ring)] bg-[var(--k-known-tint)] text-[var(--k-known-text)]",
              className,
            )}
          >
            {notice.text}
          </p>
        )}
      </div>
    </>
  );
}
