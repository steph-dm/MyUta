import { useEffect } from "react";
import { toast, Toaster } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";

/*
 * Short messages: at the bottom, above the player (the only control docked there), for five
 * seconds. Messages about an open dialog belong inside it (see DialogMessage).
 */
const above = (space: string) => ({
  bottom: `calc(var(--player-height, 0px) + ${space} + env(safe-area-inset-bottom))`,
});

export default function Toasts() {
  const { theme } = useTheme();

  // Dialogs have their buttons at the bottom as well: a message still on screen makes way.
  useEffect(() => {
    let open = document.body.hasAttribute("data-scroll-locked"); // set by Radix
    const observer = new MutationObserver(() => {
      const now = document.body.hasAttribute("data-scroll-locked");
      if (now && !open) toast.dismiss();
      open = now;
    });
    observer.observe(document.body, { attributeFilter: ["data-scroll-locked"] });
    return () => observer.disconnect();
  }, []);

  return (
    <Toaster
      richColors
      position="bottom-right"
      // from 640px up the player floats 16px above the edge
      offset={above("2rem")}
      mobileOffset={above("0.5rem")}
      duration={5000}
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
