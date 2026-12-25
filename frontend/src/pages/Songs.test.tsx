import type { ComponentProps } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { FetchResult } from "@apollo/client";
import type { MockedResponse } from "@apollo/client/testing";
import { describe, expect, it, vi } from "vitest";
import { SONGS } from "@/graphql/library";
import { renderWithProviders } from "@/test/utils";
import Songs from "./Songs";

// each song card draws exactly one Card
const cards = vi.hoisted(() => ({ drawn: 0 }));
vi.mock("@/components/ui/card", async (original) => {
  const real = await original<typeof import("@/components/ui/card")>();
  return {
    ...real,
    Card: (p: ComponentProps<typeof real.Card>) => {
      cards.drawn++;
      return <real.Card {...p} />;
    },
  };
});

const page = (
  search: string | null,
  offset: number,
  totalCount: number,
  titles: string[],
  delay = 0,
): MockedResponse => ({
  request: {
    query: SONGS,
    variables: {
      filter: { search, genres: null, favoritesOnly: false },
      sort: "TITLE_ASC",
      limit: 50,
      offset,
    },
  },
  delay,
  maxUsageCount: 2,
  result: {
    data: {
      songs: {
        __typename: "SongPage",
        totalCount,
        items: titles.map((title) => ({
          __typename: "Song",
          id: title,
          title,
          genres: ["POP"],
          youtubeUrl: null,
          generatedYoutube: false,
          isFavorite: false,
          reviewCount: 1,
          artist: { __typename: "Artist", id: "a1", name: "YOASOBI" },
        })),
      },
    },
  },
});

describe("Songs while results load", () => {
  it("asks the server once for a word typed in one go", async () => {
    const asked: string[] = [];
    const counting = (search: string | null, titles: string[]): MockedResponse => {
      const base = page(search, 0, titles.length, titles);
      const result = base.result;
      return {
        ...base,
        result: () => {
          asked.push(search ?? "");
          return result as FetchResult;
        },
      };
    };
    renderWithProviders(<Songs />, [
      counting(null, ["群青"]),
      counting("k", []),
      counting("ka", []),
      counting("kai", ["怪物"]),
    ]);
    await screen.findByText("群青");
    for (const value of ["k", "ka", "kai"])
      fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
    expect(await screen.findByText("怪物")).toBeInTheDocument();
    expect(asked).toEqual(["", "kai"]);
  });

  it("returns to the last page when Next was pressed on the old, longer list", async () => {
    renderWithProviders(<Songs />, [
      page(null, 0, 120, ["群青"]),
      page("怪物", 0, 1, ["怪物"], 20),
      page("怪物", 50, 1, [], 40),
    ]);
    await screen.findByText("群青");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "怪物" } });
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText("怪物")).toBeInTheDocument();
    expect(screen.getByText("1 / 1")).toBeInTheDocument();
  });

  it("does not call the library empty while the unfiltered list loads", async () => {
    renderWithProviders(<Songs />, [page("zzz", 0, 0, []), page(null, 0, 1, ["群青"], 20)]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    await screen.findByText("No results");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    await waitFor(() => expect(screen.queryByText("No results")).not.toBeInTheDocument());
    expect(screen.queryByText("No songs yet")).not.toBeInTheDocument();
    expect(await screen.findByText("群青")).toBeInTheDocument();
  });

  it("does not draw the cards again for every letter typed", async () => {
    renderWithProviders(<Songs />, [page(null, 0, 2, ["群青", "怪物"])]);
    await screen.findByText("群青");
    cards.drawn = 0;
    for (const value of ["k", "ka", "kai"])
      fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
    expect(screen.getByRole("searchbox")).toHaveValue("kai");
    expect(cards.drawn).toBe(0);
  });
});
