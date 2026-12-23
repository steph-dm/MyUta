import { useEffect, useState } from "react";
import { toast, Toaster } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";

/*
 * Short messages: at the bottom, above the player (the only control docked there), for five
 * seconds. Messages about an open dialog belong inside it (see DialogMessage).
 */
const above = (space: string) => ({
  bottom: `calc(var(--player-height, 0px) + ${space} + env(safe-area-inset-bottom))`,
});

const dialogOpen = () => document.body.hasAttribute("data-scroll-locked"); // set by Radix

export default function Toasts() {
  const { theme } = useTheme();

  // Dialogs have their buttons at the bottom as well: a message on screen makes way for them,
  // and one that arrives meanwhile (a favourite that failed) waits until they are closed.
  const [waiting, setWaiting] = useState(dialogOpen);
  useEffect(() => {
    let open = dialogOpen();
    const observer = new MutationObserver(() => {
      if (dialogOpen() === open) return;
      open = !open;
      if (open) toast.dismiss();
      setWaiting(open);
    });
    observer.observe(document.body, { attributeFilter: ["data-scroll-locked"] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (waiting) return;
    // Sonner starts the clock of a message again only when the message changes.
    const kinds = { success: toast.success, error: toast.error, info: toast.info };
    for (const t of toast.getToasts())
      if ("title" in t) (kinds[t.type as keyof typeof kinds] ?? toast)(t.title, { id: t.id });
  }, [waiting]);

  return (
    <Toaster
      richColors
      position="bottom-right"
      // from 640px up the player floats 16px above the edge
      offset={above("2rem")}
      mobileOffset={above("0.5rem")}
      duration={waiting ? Infinity : 5000}
      style={waiting ? { visibility: "hidden" } : undefined}
      visibleToasts={1}
      theme={theme}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-[10px] !border !border-[var(--k-border-strong)] !bg-card !text-foreground !shadow-none obsidian-specular",
          description: "!text-muted-foreground",
        },
      }}
    />
  );
}
