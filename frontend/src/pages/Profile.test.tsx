import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FAVORITES } from "@/graphql/library";
import { REVIEWS } from "@/graphql/reviews";
import { renderWithProviders } from "@/test/utils";
import Profile from "./Profile";

describe("Profile while the library is unreachable", () => {
  it("shows errors with a retry, not an empty history or empty favourites", async () => {
    renderWithProviders(
      <Profile />,
      [
        {
          request: { query: REVIEWS, variables: { limit: 5 } },
          error: new Error("offline"),
        },
        { request: { query: FAVORITES }, error: new Error("offline") },
      ],
      "/profile",
    );
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    const alerts = screen.getAllByRole("alert");
    for (const alert of alerts)
      expect(within(alert).getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText("No takes recorded yet.")).not.toBeInTheDocument();
    expect(screen.queryByText(/No favourites yet/)).not.toBeInTheDocument();
    expect(screen.queryByText("0 songs")).not.toBeInTheDocument();
  });
});
