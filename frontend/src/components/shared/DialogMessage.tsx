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
  // the live region is there before its text, or screen readers miss it
  return (
    <div role="status">
      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : undefined}
          className={cn(
            "rounded-md border px-3 py-2 text-sm",
            notice.tone === "error"
              ? "border-[var(--k-danger-ring)] bg-[var(--k-danger-bg)] text-[var(--k-danger-light)]"
              : "border-[var(--k-known-ring)] bg-[var(--k-known-tint)] text-[var(--k-known-text)]",
            className,
          )}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
}
