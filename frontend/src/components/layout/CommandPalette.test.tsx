import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { ME, UPDATE_PROFILE } from "@/graphql/account";
import { ARTISTS, SONGS } from "@/graphql/library";
import { renderWithProviders } from "@/test/utils";
import CommandPalette from "./CommandPalette";

function songMock(search: string, title: string, delay = 10) {
  return {
    request: {
      query: SONGS,
      variables: { filter: { search }, limit: 6, offset: 0 },
    },
    delay,
    result: {
      data: {
        songs: {
          __typename: "SongConnection",
          totalCount: title ? 1 : 0,
          items: title
            ? [
                {
                  __typename: "Song",
                  id: "s1",
                  title,
                  genres: ["POP"],
                  youtubeUrl: null,
                  generatedYoutube: false,
                  isFavorite: false,
                  reviewCount: 4,
                  artist: { __typename: "Artist", id: "a1", name: "YOASOBI" },
                },
              ]
            : [],
        },
      },
    },
  };
}

function artistEmptyMock(search: string, delay = 10) {
  return {
    request: {
      query: ARTISTS,
      variables: { filter: { search }, limit: 5, offset: 0 },
    },
    delay,
    result: {
      data: {
        artists: { __typename: "ArtistConnection", totalCount: 0, items: [] },
      },
    },
  };
}

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

describe("CommandPalette", () => {
  it("renders actions and navigation items without illegal ARIA separators and triggers onLogTake", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onLogTake = vi.fn();
    renderWithProviders(<CommandPalette open onOpenChange={onOpenChange} onLogTake={onLogTake} />);

    expect(screen.getByPlaceholderText(/Jump to page/i)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Quick Command" })).toBeInTheDocument();
    const listbox = screen.getByRole("listbox", { name: "Quick Command" });
    expect(listbox.querySelector('[role="separator"]')).toBeNull();

    await user.click(screen.getByText("Log a take"));
    expect(onLogTake).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("queries songs and artists when typing a search term", async () => {
    const user = userEvent.setup();
    const mocks = [
      {
        request: {
          query: SONGS,
          variables: { filter: { search: "夜に駆ける" }, limit: 6, offset: 0 },
        },
        result: {
          data: {
            songs: {
              __typename: "SongConnection",
              totalCount: 1,
              items: [
                {
                  __typename: "Song",
                  id: "s1",
                  title: "夜に駆ける",
                  genres: ["POP"],
                  youtubeUrl: null,
                  generatedYoutube: false,
                  isFavorite: false,
                  reviewCount: 4,
                  artist: { __typename: "Artist", id: "a1", name: "YOASOBI" },
                },
              ],
            },
          },
        },
      },
      {
        request: {
          query: ARTISTS,
          variables: { filter: { search: "夜に駆ける" }, limit: 5, offset: 0 },
        },
        result: {
          data: {
            artists: {
              __typename: "ArtistConnection",
              totalCount: 0,
              items: [],
            },
          },
        },
      },
    ];

    renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} onLogTake={vi.fn()} />, mocks);

    await user.type(screen.getByPlaceholderText(/Jump to page/i), "夜に駆ける");
    await waitFor(() => expect(screen.getByText("夜に駆ける")).toBeInTheDocument());
    expect(screen.getByText("YOASOBI")).toBeInTheDocument();
  });

  it("persists language switch to the signed-in user's profile", async () => {
    const user = userEvent.setup();
    let updatedLang: string | null = null;
    const me = {
      __typename: "User",
      id: "u1",
      email: "singer@example.com",
      name: "Singer",
      language: "en",
      defaultMachineType: "DAM",
      emailVerified: true,
      createdAt: "2026-01-01T00:00:00Z",
    };
    const mocks = [
      { request: { query: ME }, result: { data: { me } } },
      {
        request: { query: UPDATE_PROFILE, variables: { input: { language: "ja" } } },
        result: () => {
          updatedLang = "ja";
          return { data: { updateProfile: { ...me, language: "ja" } } };
        },
      },
    ];

    renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} onLogTake={vi.fn()} />, mocks);

    await waitFor(() => expect(screen.getByText(/Switch language/)).toBeInTheDocument());
    await user.click(screen.getByText(/Switch language/));
    await waitFor(() => expect(updatedLang).toBe("ja"));
    await waitFor(() => expect(document.documentElement.lang).toBe("ja"));
  });

  it("renders searching and empty status outside the listbox when nothing matches", async () => {
    const user = userEvent.setup();
    const mocks = [
      {
        request: {
          query: SONGS,
          variables: { filter: { search: "zzzz-no-match" }, limit: 6, offset: 0 },
        },
        delay: 40,
        result: {
          data: {
            songs: { __typename: "SongConnection", totalCount: 0, items: [] },
          },
        },
      },
      {
        request: {
          query: ARTISTS,
          variables: { filter: { search: "zzzz-no-match" }, limit: 5, offset: 0 },
        },
        delay: 40,
        result: {
          data: {
            artists: { __typename: "ArtistConnection", totalCount: 0, items: [] },
          },
        },
      },
    ];

    renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} onLogTake={vi.fn()} />, mocks);

    const input = screen.getByPlaceholderText(/Jump to page/i);
    await user.type(input, "zzzz-no-match");

    // While debouncing/querying with no local matches, status is visible outside listbox.
    const searchingStatus = screen.getByRole("status");
    expect(searchingStatus).toHaveTextContent(/Searching/i);
    const listbox = screen.getByRole("listbox");
    expect(listbox.contains(searchingStatus)).toBe(false);

    // Once queries settle with zero items, explicit "No results" status renders outside listbox.
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No results"));
    const emptyStatus = screen.getByRole("status");
    expect(listbox.contains(emptyStatus)).toBe(false);
    expect(listbox.querySelector("[cmdk-empty]")).toBeNull();
    expect(listbox.textContent?.trim()).toBe("");

    // Clearing the query restores local actions and removes the empty status.
    await user.clear(input);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("Log a take")).toBeInTheDocument();
  });

  it("shows load-failed status outside listbox if backend search fails", async () => {
    const user = userEvent.setup();
    const mocks = [
      {
        request: {
          query: SONGS,
          variables: { filter: { search: "qqqq-err" }, limit: 6, offset: 0 },
        },
        error: new Error("Network error"),
      },
      {
        request: {
          query: ARTISTS,
          variables: { filter: { search: "qqqq-err" }, limit: 5, offset: 0 },
        },
        error: new Error("Network error"),
      },
    ];

    renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} onLogTake={vi.fn()} />, mocks);

    await user.type(screen.getByPlaceholderText(/Jump to page/i), "qqqq-err");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("The data could not be loaded."),
    );
    const listbox = screen.getByRole("listbox");
    expect(listbox.contains(screen.getByRole("status"))).toBe(false);
  });

  it("resets query and status when closed externally via the open prop (Ctrl+K toggle)", async () => {
    const user = userEvent.setup();
    const mocks = [songMock("zzzz", "", 10), artistEmptyMock("zzzz", 10)];
    const { rerender } = renderWithProviders(
      <CommandPalette open onOpenChange={vi.fn()} onLogTake={vi.fn()} />,
      mocks,
    );

    const input = screen.getByPlaceholderText(/Jump to page/i);
    await user.type(input, "zzzz");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No results"));

    rerender(<CommandPalette open={false} onOpenChange={vi.fn()} onLogTake={vi.fn()} />);
    rerender(<CommandPalette open onOpenChange={vi.fn()} onLogTake={vi.fn()} />);

    expect(screen.getByPlaceholderText(/Jump to page/i)).toHaveValue("");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("Log a take")).toBeInTheDocument();
  });

  it("clears remote state when input is cleared so re-typing the same query never leaks stale hits", async () => {
    const user = userEvent.setup();
    const mocks = [
      songMock("夜", "夜に駆ける", 10),
      artistEmptyMock("夜", 10),
      songMock("夜", "", 40),
      artistEmptyMock("夜", 40),
    ];
    renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} onLogTake={vi.fn()} />, mocks);

    const input = screen.getByPlaceholderText(/Jump to page/i);
    await user.type(input, "夜");
    await waitFor(() => expect(screen.getByText("夜に駆ける")).toBeInTheDocument());

    await user.clear(input);
    await user.type(input, "夜");

    // Immediately after re-typing, stale song must not leak and Searching status must appear.
    expect(screen.queryByText("夜に駆ける")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Searching/i);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No results"));
  });

  it("ignores slow out-of-order responses from superseded queries", async () => {
    const user = userEvent.setup();
    let slowDispatched = false;
    let slowSettled = false;
    const slowSongResult = songMock("qqq1", "SlowStaleSong").result;
    const mocks = [
      {
        request: { query: SONGS },
        variableMatcher: (vars: Record<string, unknown>) => {
          const match = (vars?.filter as { search?: string } | undefined)?.search === "qqq1";
          if (match) slowDispatched = true;
          return match;
        },
        delay: 300,
        result: () => {
          slowSettled = true;
          return slowSongResult;
        },
      },
      artistEmptyMock("qqq1", 300),
      songMock("qqq2", "", 10),
      artistEmptyMock("qqq2", 10),
    ];
    renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} onLogTake={vi.fn()} />, mocks);

    const input = screen.getByPlaceholderText(/Jump to page/i);
    await user.type(input, "qqq1");
    await waitFor(() => expect(slowDispatched).toBe(true));

    // Change query while qqq1 is in flight; qqq2 settles first, and late qqq1 must be ignored.
    await user.clear(input);
    await user.type(input, "qqq2");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("No results"));
    await waitFor(() => expect(slowSettled).toBe(true));
    expect(screen.queryByText("SlowStaleSong")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("No results");
  });

  it("navigates to an asynchronously fetched song with Enter", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const mocks = [songMock("夜に駆ける", "夜に駆ける", 10), artistEmptyMock("夜に駆ける", 10)];
    renderWithProviders(
      <>
        <CommandPalette open onOpenChange={onOpenChange} onLogTake={vi.fn()} />
        <CurrentPath />
      </>,
      mocks,
      "/dashboard",
    );

    const input = screen.getByPlaceholderText(/Jump to page/i);
    await user.type(input, "夜に駆ける");
    await waitFor(() => expect(screen.getByText("夜に駆ける")).toBeInTheDocument());

    await user.keyboard("{Enter}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.getByTestId("current-path")).toHaveTextContent("/songs/s1");
  });

  it("says that the search failed even when pages and commands match", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} onLogTake={vi.fn()} />, [
      { ...songMock("so", ""), result: undefined, error: new Error("offline") },
      artistEmptyMock("so"),
    ]);
    await user.type(screen.getByRole("combobox"), "so");
    expect(await screen.findByText("The data could not be loaded.")).toBeInTheDocument();
    expect(screen.getByText("Songs")).toBeInTheDocument(); // the page link still helps
  });
});
