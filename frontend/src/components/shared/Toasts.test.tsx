import { act, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/contexts/ThemeContext";
import Toasts from "./Toasts";

describe("short messages", () => {
  afterEach(() => {
    act(() => {
      toast.dismiss();
    });
    vi.useRealTimers();
    document.body.removeAttribute("data-scroll-locked");
  });
  const show = async (text: string, kind: "success" | "error" = "success") => {
    render(
      <ThemeProvider>
        <Toasts />
      </ThemeProvider>,
    );
    act(() => {
      toast[kind](text);
    });
    return screen.findByText(text);
  };

  it("sit at the bottom, above the player whatever its height", async () => {
    await show("Take saved");
    const box = document.querySelector<HTMLElement>("[data-sonner-toaster]")!;
    expect(box).toHaveAttribute("data-y-position", "bottom");
    for (const offset of ["--offset-bottom", "--mobile-offset-bottom"])
      expect(box.style.getPropertyValue(offset)).toContain("var(--player-height, 0px)");
  });

  it("stay for five seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await show("Take saved");
    await act(() => vi.advanceTimersByTimeAsync(4_500));
    expect(screen.getByText("Take saved")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(screen.queryByText("Take saved")).not.toBeInTheDocument();
  });

  it("make way for a dialog, whose buttons are at the bottom too", async () => {
    await show("Take saved");
    document.body.setAttribute("data-scroll-locked", "1"); // set by Radix
    await waitFor(() => expect(screen.queryByText("Take saved")).not.toBeInTheDocument());
  });

  it("wait for an open dialog to close, and then get their five seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    document.body.setAttribute("data-scroll-locked", "1");
    const text = await show("Favourite not saved", "error");
    const box = () => text.closest<HTMLElement>("[data-sonner-toaster]")!;
    expect(box().style.visibility).toBe("hidden");
    await act(() => vi.advanceTimersByTimeAsync(20_000)); // a long form
    document.body.removeAttribute("data-scroll-locked");
    await waitFor(() => expect(box().style.visibility).toBe(""));
    // still recognisable as an error
    expect(text.closest("[data-sonner-toast]")).toHaveAttribute("data-type", "error");
    await act(() => vi.advanceTimersByTimeAsync(4_000));
    expect(screen.getByText("Favourite not saved")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(screen.queryByText("Favourite not saved")).not.toBeInTheDocument();
  });
});
