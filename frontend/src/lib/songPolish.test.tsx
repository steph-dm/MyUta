import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { DASHBOARD } from "@/graphql/reviews";
import { renderWithProviders, serverInfoMock } from "@/test/utils";
import Dashboard from "@/pages/Dashboard";
import Demo from "@/pages/Demo";
import { daysSinceDay, lyricVocabUrl, staleBelowGoalDays } from "@/lib/songPolish";

describe("songPolish helpers", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("counts days in the singer's own time zone (a morning in Japan is still yesterday in UTC)", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    const morning = new Date("2026-12-24T07:30:00+09:00");
    expect(daysSinceDay("2026-11-24", morning)).toBe(30);
    expect(daysSinceDay("2026-12-24", morning)).toBe(0);
  });

  it("flags below-goal songs unpractised for 30+ days and ignores achieved or recent goals", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    expect(
      staleBelowGoalDays(
        { achieved: false },
        [{ machineType: "DAM", date: "2026-11-20" }],
        "DAM",
        now,
      ),
    ).toBe(32);
    expect(
      staleBelowGoalDays(
        { achieved: true },
        [{ machineType: "DAM", date: "2026-10-01" }],
        "DAM",
        now,
      ),
    ).toBeNull();
    expect(
      staleBelowGoalDays(
        { achieved: false },
        [{ machineType: "DAM", date: "2026-12-10" }],
        "DAM",
        now,
      ),
    ).toBeNull();
    expect(
      staleBelowGoalDays(undefined, [{ machineType: "DAM", date: "2026-01-01" }], "DAM", now),
    ).toBeNull();
  });

  it("builds a safe Jisho lyric-vocab link-out URL", () => {
    expect(lyricVocabUrl("アイドル")).toBe(
      "https://jisho.org/search/%E3%82%A2%E3%82%A4%E3%83%89%E3%83%AB",
    );
    expect(lyricVocabUrl("   ")).toBeNull();
  });
});

describe("Dashboard OCR zero-state and read-only Demo profile", () => {
  it("does not offer photo reading when the server has it switched off", async () => {
    const empty = {
      __typename: "DashboardStats",
      totalReviews: 0,
      totalSongs: 0,
      totalArtists: 0,
      sessionsLast30Days: 0,
      sessionsPrev30Days: 0,
      mostPracticed: null,
      commonIssues: [],
      machineStats: [],
    };
    renderWithProviders(
      <Dashboard />,
      [{ request: { query: DASHBOARD }, result: { data: { dashboardStats: empty } } }],
      "/dashboard",
      serverInfoMock({ ocrEnabled: false }),
    );
    expect(await screen.findByRole("button", { name: "Log a take" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /photo/i })).not.toBeInTheDocument();
  });

  it("shows prominent Photo OCR zero-state CTA when user has 0 takes", async () => {
    renderWithProviders(<Dashboard />, [
      {
        request: { query: DASHBOARD },
        result: {
          data: {
            dashboardStats: {
              __typename: "DashboardStats",
              totalReviews: 0,
              totalSongs: 0,
              totalArtists: 0,
              sessionsLast30Days: 0,
              sessionsPrev30Days: 0,
              mostPracticed: null,
              commonIssues: [],
              machineStats: [],
            },
          },
        },
      },
    ]);
    expect(await screen.findByText(/Read from photo/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Log a take/i })).toBeInTheDocument();
  });

  it("renders read-only guest demo karaoke profile with revisit badge and lyric-vocab link", async () => {
    renderWithProviders(<Demo />, [], "/demo");
    expect(await screen.findByText(/Read-only demo/i)).toBeInTheDocument();
    expect(screen.getByText(/アイドル/)).toBeInTheDocument();
    expect(screen.getAllByText(/Revisit/i)).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: /Lyric vocab/i })[0]).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );
  });
});
