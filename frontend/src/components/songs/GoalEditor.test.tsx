import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SET_SONG_GOAL } from "@/graphql/library";
import { renderWithProviders } from "@/test/utils";
import GoalEditor from "./GoalEditor";

describe("a goal that could not be saved", () => {
  it("says so beside the field, also when the popover was closed too early", async () => {
    renderWithProviders(<GoalEditor songId="s1" machine="DAM" />, [
      {
        request: {
          query: SET_SONG_GOAL,
          variables: { songId: "s1", machineType: "DAM", targetScore: 90 },
        },
        delay: 60,
        error: new Error("offline"),
      },
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Set goal" }));
    const field = screen.getByLabelText(/Target score/);
    fireEvent.change(field, { target: { value: "90" } });
    fireEvent.submit(field.closest("form")!);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(await screen.findByRole("alert")).toHaveTextContent("No connection to the server.");
    expect(screen.getByLabelText(/Target score/)).toHaveValue(90);
  });
});
