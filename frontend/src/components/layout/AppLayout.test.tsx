import { useEffect, useState } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { DASHBOARD } from "@/graphql/reviews";
import Toasts from "@/components/shared/Toasts";
import { usePlayer } from "@/contexts/PlayerContext";
import { toast } from "@/lib/toast";
import { renderWithProviders } from "@/test/utils";
import AppLayout from "./AppLayout";

const dashMock = {
  request: { query: DASHBOARD },
  result: {
    data: {
      dashboardStats: {
        __typename: "DashboardStats",
        totalReviews: 1,
        totalSongs: 1,
        totalArtists: 1,
        sessionsLast30Days: 1,
        sessionsPrev30Days: 0,
        mostPracticed: null,
        commonIssues: [],
        machineStats: [],
      },
    },
  },
};

function StartPlayer() {
  const { play } = usePlayer();
  useEffect(() => {
    play({ url: "https://youtu.be/aaaaaaaaaaa", title: "Demo", artist: "YOASOBI" });
  }, [play]);
  return <div>page-content</div>;
}

describe("AppLayout IME guards and mobile FloatingPlayer spacing", () => {
  it("ignores Ctrl+K and n shortcuts while an IME composition is active", async () => {
    renderWithProviders(
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<div>dashboard-body</div>} />
        </Route>
      </Routes>,
      [dashMock],
      "/dashboard",
    );

    await screen.findByText("dashboard-body");

    fireEvent.keyDown(window, { key: "k", ctrlKey: true, isComposing: true });
    expect(screen.queryByRole("combobox", { name: "Quick Command" })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true, keyCode: 229 });
    expect(screen.queryByRole("combobox", { name: "Quick Command" })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "n", isComposing: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "n", keyCode: 229 });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ignores Escape on mobile drawer while IME is composing and adds bottom padding for FloatingPlayer", async () => {
    const origMatch = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }));
    window.YT = {
      PlayerState: { ENDED: 0 },
      Player: vi.fn(function (this: unknown) {
        return { destroy: () => undefined };
      }) as never,
    };

    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(293);
    try {
      renderWithProviders(
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<StartPlayer />} />
          </Route>
        </Routes>,
        [dashMock],
        "/dashboard",
      );

      await screen.findByText("page-content");
      const main = document.getElementById("main")!;
      // the space reserved below the content is the measured height of the player
      expect(main.className.match(/pb-\[calc\(var\(--player-height,0px\)/g)).toHaveLength(2);
      const reserved = () => document.documentElement.style.getPropertyValue("--player-height");
      await waitFor(() => expect(reserved()).toBe("293px"));

      const menuBtn = screen.getByRole("button", { name: "Open menu" });
      fireEvent.click(menuBtn);
      await waitFor(() =>
        expect(document.getElementById("app-sidebar")?.hasAttribute("inert")).toBe(false),
      );

      fireEvent.keyDown(window, { key: "Escape", isComposing: true });
      expect(document.getElementById("app-sidebar")?.hasAttribute("inert")).toBe(false);

      fireEvent.keyDown(window, { key: "Escape", keyCode: 229 });
      expect(document.getElementById("app-sidebar")?.hasAttribute("inert")).toBe(false);

      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() =>
        expect(document.getElementById("app-sidebar")?.hasAttribute("inert")).toBe(true),
      );

      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      await waitFor(() => expect(reserved()).toBe(""));
    } finally {
      height.mockRestore();
      window.matchMedia = origMatch;
    }
  });
});

describe("AppLayout and the player", () => {
  it("ends playback when the signed-in area closes, so the next account does not inherit it", async () => {
    function Shell() {
      const { current, play } = usePlayer();
      const [open, setOpen] = useState(true);
      return (
        <>
          <output data-testid="playing">{current?.title ?? "nothing"}</output>
          <button
            onClick={() =>
              play({ url: "https://youtu.be/aaaaaaaaaaa", title: "群青", artist: "YOASOBI" })
            }
          >
            start song
          </button>
          <button onClick={() => setOpen(false)}>leave</button>
          {open && <AppLayout />}
        </>
      );
    }
    renderWithProviders(<Shell />, [dashMock], "/dashboard");
    fireEvent.click(await screen.findByRole("button", { name: "start song" }));
    expect(screen.getByTestId("playing")).toHaveTextContent("群青");
    fireEvent.click(screen.getByRole("button", { name: "leave" }));
    await waitFor(() => expect(screen.getByTestId("playing")).toHaveTextContent("nothing"));
  });
});

describe("a message on screen", () => {
  const phone = (query: string) => ({ matches: false, media: query }) as MediaQueryList;
  const box = () => document.querySelector<HTMLElement>("[data-sonner-toaster]")!;

  it.each([
    [
      "the phone menu",
      () => fireEvent.click(screen.getByRole("button", { name: "Open menu" })),
      () => fireEvent.keyDown(window, { key: "Escape" }),
    ],
    [
      "the command palette",
      () => fireEvent.keyDown(window, { key: "k", ctrlKey: true }),
      () => fireEvent.keyDown(window, { key: "k", ctrlKey: true }),
    ],
  ])("makes way for %s and comes back afterwards", async (_name, open, close) => {
    const original = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...original(query),
      ...phone(query),
    }));
    renderWithProviders(
      <>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<div>dashboard-body</div>} />
          </Route>
        </Routes>
        <Toasts />
      </>,
      [dashMock],
      "/dashboard",
    );
    await screen.findByText("dashboard-body");
    act(() => toast.error("Favourite not saved"));
    await screen.findByText("Favourite not saved");
    expect(box().style.visibility).toBe("");
    open();
    // at once, not after an animation: the log-out button is underneath
    expect(box().style.visibility).toBe("hidden");
    await waitFor(() => expect(screen.queryByText("Favourite not saved")).not.toBeInTheDocument());
    close();
    await screen.findByText("Favourite not saved");
    expect(box().style.visibility).toBe("");
    act(() => toast.clear());
    vi.restoreAllMocks();
  });
});
