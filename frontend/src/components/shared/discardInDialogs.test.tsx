import type { ReactElement } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EditArtistDialog } from "@/components/artists/ArtistDialogs";
import EditReviewDialog from "@/components/reviews/EditReviewDialog";
import LogReviewDialog from "@/components/reviews/LogReviewDialog";
import EditSongDialog from "@/components/songs/EditSongDialog";
import { renderWithProviders } from "@/test/utils";

const review = {
  __typename: "Review" as const,
  id: "r1",
  date: "2026-12-20",
  score: 88.5,
  machineType: "DAM" as const,
  keyChange: 0,
  variant: null,
  issues: ["RHYTHM" as const],
  notes: "steady",
  isPersonalBest: false,
  createdAt: "2026-12-20T12:00:00Z",
  details: null,
};
const song = {
  __typename: "Song" as const,
  id: "s1",
  title: "群青",
  genres: ["POP" as const],
  youtubeUrl: null,
  generatedYoutube: false,
  isFavorite: false,
  reviewCount: 1,
  artist: { __typename: "Artist" as const, id: "a1", name: "YOASOBI" },
};

/** [name, dialog, a field, whether closing an untouched dialog must stay silent] */
const DIALOGS: [string, (close: () => void) => ReactElement, string][] = [
  [
    "edit take",
    (close) => (
      <EditReviewDialog
        review={review}
        song={{ title: "群青", artistName: "YOASOBI" }}
        onClose={close}
      />
    ),
    "Notes (optional)",
  ],
  ["log a take", (close) => <LogReviewDialog open onOpenChange={close} />, "Notes (optional)"],
  ["edit song", (close) => <EditSongDialog song={song} onClose={close} />, "Title"],
  [
    "rename artist",
    (close) => <EditArtistDialog artist={{ id: "a1", name: "YOASOBI" }} onClose={close} />,
    "Name",
  ],
];

describe.each(DIALOGS)("closing '%s'", (_name, dialog, field) => {
  const question = () => screen.queryByRole("alertdialog", { name: "Discard your changes?" });

  it("is silent when nothing changed", async () => {
    const close = vi.fn();
    renderWithProviders(dialog(close));
    fireEvent.keyDown(await screen.findByLabelText(field), { key: "Escape" });
    expect(question()).not.toBeInTheDocument();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it.each(["Escape", "Cancel"])("asks when something changed (%s)", async (way) => {
    const close = vi.fn();
    renderWithProviders(dialog(close));
    const input = await screen.findByLabelText(field);
    fireEvent.change(input, { target: { value: "changed" } });
    if (way === "Escape") fireEvent.keyDown(input, { key: "Escape" });
    else fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: way }));
    expect(question()).toBeInTheDocument();
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(question()).not.toBeInTheDocument());
    expect(screen.getByLabelText(field)).toHaveValue("changed");
  });
});
