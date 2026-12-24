import { useState } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "@/lib/toast";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeleteArtistDialog } from "@/components/artists/ArtistDialogs";
import { DELETE_ARTIST, DELETE_SONG } from "@/graphql/library";
import { renderWithProviders } from "@/test/utils";
import DeleteSongDialog from "./DeleteSongDialog";

describe("a delete that fails", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    [
      "song",
      DELETE_SONG,
      (onClose: () => void) => (
        <DeleteSongDialog song={{ id: "x", title: "群青", reviewCount: 2 }} onClose={onClose} />
      ),
    ],
    [
      "artist",
      DELETE_ARTIST,
      (onClose: () => void) => (
        <DeleteArtistDialog
          artist={{ id: "x", name: "YOASOBI", songCount: 1, reviewCount: 2 }}
          onClose={onClose}
        />
      ),
    ],
  ] as const)("says so inside the question (%s)", async (_name, query, dialog) => {
    const floating = vi.spyOn(toast, "error");
    const onClose = vi.fn();
    renderWithProviders(dialog(onClose), [
      { request: { query, variables: { id: "x" } }, error: new Error("offline") },
    ]);
    const question = await screen.findByRole("alertdialog");
    fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
    const alert = await within(question).findByRole("alert");
    expect(alert).toHaveTextContent("No connection to the server.");
    expect(onClose).not.toHaveBeenCalled();
    expect(floating).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(within(question).getByRole("button", { name: "Delete" })).toBeEnabled(),
    );
  });
});

describe("a slow delete", () => {
  it("keeps its question open until the answer is there, and starts clean for the next song", async () => {
    function Page() {
      const [song, setSong] = useState<string | null>("群青");
      return (
        <>
          <button onClick={() => setSong("怪物")}>other song</button>
          <DeleteSongDialog
            song={song ? { id: song, title: song, reviewCount: 1 } : null}
            onClose={() => setSong(null)}
          />
        </>
      );
    }
    renderWithProviders(<Page />, [
      {
        request: { query: DELETE_SONG, variables: { id: "群青" } },
        delay: 60,
        error: new Error("offline"),
      },
    ]);
    const question = await screen.findByRole("alertdialog", { name: /群青/ });
    fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
    fireEvent.keyDown(question, { key: "Escape" });
    expect(await within(question).findByRole("alert")).toHaveTextContent("No connection");
    fireEvent.click(within(question).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "other song" }));
    const next = await screen.findByRole("alertdialog", { name: /怪物/ });
    expect(within(next).queryByRole("alert")).not.toBeInTheDocument();
  });
});
