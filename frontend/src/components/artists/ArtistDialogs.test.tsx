import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MERGE_ARTISTS, UPDATE_ARTIST } from "@/graphql/library";
import { renderWithProviders } from "@/test/utils";
import { EditArtistDialog } from "./ArtistDialogs";

describe("merging two artists", () => {
  it("says in the question when it failed, and keeps the question open", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <EditArtistDialog artist={{ id: "a1", name: "Yoasobi" }} onClose={onClose} />,
      [
        {
          request: { query: UPDATE_ARTIST, variables: { id: "a1", name: "YOASOBI" } },
          result: {
            errors: [
              {
                message: "exists",
                extensions: {
                  code: "CONFLICT",
                  reason: "ARTIST_EXISTS",
                  existingArtistId: "a2",
                  existingArtistName: "YOASOBI",
                },
              } as never,
            ],
          },
        },
        {
          request: { query: MERGE_ARTISTS, variables: { sourceId: "a1", targetId: "a2" } },
          error: new Error("offline"),
        },
      ],
    );
    const field = await screen.findByRole("textbox");
    fireEvent.change(field, { target: { value: "YOASOBI" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const question = await screen.findByRole("alertdialog");
    fireEvent.click(within(question).getByRole("button", { name: "Merge" }));
    expect(await within(question).findByRole("alert")).toHaveTextContent(
      "No connection to the server.",
    );
    expect(onClose).not.toHaveBeenCalled();
  });
});
