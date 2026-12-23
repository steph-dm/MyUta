import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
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
