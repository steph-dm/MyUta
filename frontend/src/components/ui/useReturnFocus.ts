import { useRef } from "react";

interface AutoFocusHandlers {
  onOpenAutoFocus?: (e: Event) => void;
  onCloseAutoFocus?: (e: Event) => void;
}

/**
 * Returns the focus to where it was before a dialog opened. Radix only does so for dialogs
 * with a Trigger; ours are opened by state, and the focus was lost to the page.
 */
export function useReturnFocus({ onOpenAutoFocus, onCloseAutoFocus }: AutoFocusHandlers) {
  const before = useRef<Element | null>(null);
  return {
    onOpenAutoFocus: (e: Event) => {
      before.current = document.activeElement; // the dialog has not taken the focus yet
      onOpenAutoFocus?.(e);
    },
    onCloseAutoFocus: (e: Event) => {
      onCloseAutoFocus?.(e);
      const target = before.current;
      if (e.defaultPrevented || !(target instanceof HTMLElement) || !target.isConnected) return;
      e.preventDefault();
      target.focus();
    },
  };
}
