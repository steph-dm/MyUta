import { useSyncExternalStore } from "react";
import { Toaster } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";
import { layerOpen, onLayers } from "@/lib/layers";

/*
 * Where short messages appear: at the bottom, above the player (the only control docked there).
 * They have no buttons, so a tap or the pointer goes through to what is underneath. Messages
 * about an open dialog belong inside it (see DialogMessage); the others wait (see lib/toast.ts).
 */
const above = (space: string) => ({
  bottom: `calc(var(--player-height, 0px) + ${space} + env(safe-area-inset-bottom))`,
});

export default function Toasts() {
  const { theme } = useTheme();
  const covered = useSyncExternalStore(onLayers, layerOpen);
  return (
    <Toaster
      richColors
      position="bottom-right"
      // from 640px up the player floats 16px above the edge
      offset={above("2rem")}
      mobileOffset={above("0.5rem")}
      style={{ pointerEvents: "none", visibility: covered ? "hidden" : undefined }}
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
