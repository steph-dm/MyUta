import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { toast } from "@/lib/toast";
import Toasts from "./Toasts";

type Kind = "dialog" | "question" | null;

function Page({ dialog }: { dialog: Kind }) {
  return (
    <ThemeProvider>
      <Toasts />
      <Dialog open={dialog === "dialog"}>
        <DialogContent>
          <DialogTitle>Log a take</DialogTitle>
          <DialogDescription>…</DialogDescription>
        </DialogContent>
      </Dialog>
      <AlertDialog open={dialog === "question"}>
        <AlertDialogContent aria-describedby={undefined}>
          <AlertDialogTitle>Delete?</AlertDialogTitle>
        </AlertDialogContent>
      </AlertDialog>
    </ThemeProvider>
  );
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Texts of the messages a user can see; one that fades out no longer counts. */
const visible = () =>
  [...document.querySelectorAll<HTMLElement>("[data-sonner-toast]:not([data-removed=true])")]
    .filter((t) => t.closest<HTMLElement>("[data-sonner-toaster]")!.style.visibility !== "hidden")
    .map((t) => t.textContent);

describe("short messages", () => {
  let page: ReturnType<typeof render>;
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    page = render(<Page dialog={null} />);
  });
  afterEach(async () => {
    act(() => toast.clear());
    await pass(500);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const say = async (
    kind: "success" | "error" | "info",
    ...args: Parameters<typeof toast.info>
  ) => {
    act(() => toast[kind](...args));
    await pass(50);
  };
  const open = async (kind: Kind) => {
    page.rerender(<Page dialog={kind} />);
    await pass(50);
  };

  it("sit at the bottom, above the player whatever its height", async () => {
    await say("success", "Take saved");
    const box = document.querySelector<HTMLElement>("[data-sonner-toaster]")!;
    expect(box).toHaveAttribute("data-y-position", "bottom");
    for (const offset of ["--offset-bottom", "--mobile-offset-bottom"])
      expect(box.style.getPropertyValue(offset)).toContain("var(--player-height, 0px)");
  });

  it("never catch a tap or the pointer", async () => {
    await say("success", "Take saved");
    expect(getComputedStyle(screen.getByText("Take saved")).pointerEvents).toBe("none");
  });

  it("stay for five seconds, or as long as they ask for", async () => {
    await say("success", "Take saved");
    await pass(4_500);
    expect(visible()).toEqual(["Take saved"]);
    await pass(600);
    expect(visible()).toEqual([]);
    await say("info", "Signed in as Bea", { duration: 10_000 });
    await pass(9_500);
    expect(visible()).toEqual(["Signed in as Bea"]);
    await pass(600);
    expect(visible()).toEqual([]);
  });

  it.each(["dialog", "question"] as const)(
    "make way for a %s, and come back for their full time",
    async (kind) => {
      await say("error", "Favourite not saved");
      await pass(400);
      await open(kind);
      expect(visible()).toEqual([]);
      await pass(60_000); // a long form
      await open(null);
      expect(visible()).toEqual(["Favourite not saved"]);
      // still recognisable as an error
      expect(
        screen.getByText("Favourite not saved").closest("[data-sonner-toast]"),
      ).toHaveAttribute("data-type", "error");
      await pass(4_500);
      expect(visible()).toEqual(["Favourite not saved"]);
      await pass(600);
      expect(visible()).toEqual([]);
    },
  );

  it("wait when they are raised while a dialog is open", async () => {
    await open("dialog");
    await say("success", "Take updated");
    expect(visible()).toEqual([]);
    await open(null);
    expect(visible()).toEqual(["Take updated"]);
  });

  it("keep their order behind a dialog, and a confirmation makes room there too", async () => {
    await open("dialog");
    await say("success", "Take updated");
    await say("error", "Could not update");
    await open(null);
    expect(visible()).toEqual(["Take updated"]);
    await pass(2_500);
    expect(visible()).toEqual(["Could not update"]);
  });

  it("do not repeat an old confirmation", async () => {
    await say("success", "Take saved");
    await open("dialog");
    await pass(11_000);
    await open(null);
    expect(visible()).toEqual([]);
  });

  it("are not said when they are no longer true", async () => {
    let failed = true;
    await open("dialog");
    await say("error", () => (failed ? "Could not update" : null), { key: "load" });
    failed = false;
    await open(null);
    expect(visible()).toEqual([]);
  });

  it("come one after the other; only a confirmation makes room early", async () => {
    await say("success", "1 take deleted");
    await say("error", "Could not update");
    await say("error", "Favourite not saved");
    await pass(1_500);
    expect(visible()).toEqual(["1 take deleted"]);
    await pass(1_000);
    expect(visible()).toEqual(["Could not update"]);
    await pass(4_000);
    expect(visible()).toEqual(["Could not update"]);
    await pass(1_000);
    expect(visible()).toEqual(["Favourite not saved"]);
    await pass(5_500);
    expect(visible()).toEqual([]);
  });

  it("do not pile up when the same thing fails again and again", async () => {
    for (let i = 0; i < 5; i++) await say("error", "Favourite not saved");
    expect(visible()).toEqual(["Favourite not saved"]);
    await pass(5_500);
    expect(visible()).toEqual([]);
  });

  it("wait for the tab to come back from the background", async () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await say("error", "Import failed");
    await pass(20_000);
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await pass(50);
    expect(visible()).toEqual(["Import failed"]);
  });
});
