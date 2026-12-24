import { useLayoutEffect } from "react";

/*
 * What covers the page right now: dialogs, the command palette, the phone menu. Their buttons
 * are where short messages appear, so those wait until nothing is open (see lib/toast.ts).
 */
let open = 0;
const listeners = new Set<() => void>();

function change(by: number) {
  open += by;
  listeners.forEach((l) => l());
}

export const layerOpen = () => open > 0;

export function onLayers(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Rendered inside every layer for as long as it is on screen. */
export function OpenLayer() {
  useLayoutEffect(() => {
    change(1);
    return () => change(-1);
  }, []);
  return null;
}
