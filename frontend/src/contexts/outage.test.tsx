import { act, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DASHBOARD } from "@/graphql/reviews";
import { sessionEvents } from "@/lib/apollo";
import Reviews from "@/pages/Reviews";
import { renderWithProviders } from "@/test/utils";

describe("one message per failed load", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(toast, "error").mockImplementation(() => "");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.removeAttribute("data-scroll-locked");
  });
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("is the card on the page: what failed, that the data is safe, and Retry", async () => {
    renderWithProviders(
      <Reviews />,
      [{ request: { query: DASHBOARD }, error: new Error("offline") }],
      "/reviews",
    );
    act(() => sessionEvents.emit("unavailable")); // the network layer reports it first
    const card = await screen.findByRole("alert");
    expect(card).toHaveTextContent("The data could not be loaded.");
    expect(card).toHaveTextContent("Your data is safe.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    await pass(11_000);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("is one short message when the page still shows older data", async () => {
    renderWithProviders(<p>older data</p>);
    await screen.findByText("older data");
    act(() => {
      sessionEvents.emit("unavailable");
      sessionEvents.emit("unavailable"); // several queries fail together
    });
    await pass(1_000);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast.error).mock.calls[0]![0]).toMatch(/server cannot be reached/i);
  });

  it("waits until an open dialog is closed", async () => {
    renderWithProviders(<p>older data</p>);
    document.body.setAttribute("data-scroll-locked", "1"); // set by Radix for modal dialogs
    act(() => sessionEvents.emit("unavailable"));
    await pass(5_000);
    expect(toast.error).not.toHaveBeenCalled();
    document.body.removeAttribute("data-scroll-locked");
    await pass(2_000);
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
  });

  it("is dropped when the dialog stays open for long: by then it may be wrong", async () => {
    renderWithProviders(<p>older data</p>);
    document.body.setAttribute("data-scroll-locked", "1");
    act(() => sessionEvents.emit("unavailable"));
    await pass(15_000);
    document.body.removeAttribute("data-scroll-locked");
    await pass(5_000);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
