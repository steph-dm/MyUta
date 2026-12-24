import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FAVORITES } from "@/graphql/library";
import { DASHBOARD, REVIEWS } from "@/graphql/reviews";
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
        { request: { query: DASHBOARD }, error: new Error("offline") },
      ],
      "/profile",
    );
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(3));
    const alerts = screen.getAllByRole("alert");
    for (const alert of alerts)
      expect(within(alert).getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText("No takes recorded yet.")).not.toBeInTheDocument();
    expect(screen.queryByText(/No favourites yet/)).not.toBeInTheDocument();
    expect(screen.queryByText("0 songs")).not.toBeInTheDocument();
  });

  it("says when only the statistics could not be loaded, and tries again", async () => {
    renderWithProviders(<Profile />, [
      { request: { query: DASHBOARD }, error: new Error("offline") },
      {
        request: { query: DASHBOARD },
        result: {
          data: {
            dashboardStats: {
              __typename: "DashboardStats",
              totalReviews: 57,
              totalSongs: 35,
              totalArtists: 17,
              sessionsLast30Days: 1,
              sessionsPrev30Days: 0,
              mostPracticed: null,
              commonIssues: [],
              machineStats: [],
            },
          },
        },
      },
    ]);
    const heading = await screen.findByRole("heading", { level: 1 });
    // the first card after the name; the takes below have their own
    const statistics = () => heading.closest("div.space-y-5")!.children[1] as HTMLElement;
    await waitFor(() => expect(statistics()).toHaveAttribute("role", "alert"));
    expect(statistics()).toHaveTextContent("The data could not be loaded.");
    fireEvent.click(within(statistics()).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(statistics()).toHaveTextContent("57"));
  });
});
