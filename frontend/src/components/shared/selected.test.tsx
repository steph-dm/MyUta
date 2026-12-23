import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ReviewsToolbar from "@/components/reviews/ReviewsToolbar";
import { MachinePicker, PlayButton } from "@/components/shared";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useReviewTableState } from "@/hooks/useReviewTableState";
import { MACHINE_TYPES } from "@/lib/machines";
import Artists from "@/pages/Artists";
import Songs from "@/pages/Songs";
import { renderWithProviders } from "@/test/utils";

/** Solid colour is for the one main action; whatever is merely selected is tinted. */
const solid = (el: Element) =>
  el.className
    .split(/\s+/)
    .filter((c) =>
      /^(dark:)?(bg-\[var\(--k-primary\)\]|text-white|text-\[var\(--k-primary-ink\)\])$/.test(c),
    );

function expectTinted(el: Element) {
  expect(solid(el)).toEqual([]);
  expect(el.className).toMatch(/(^|\s)(dark:)?bg-/); // but visibly different from its neighbours
}

function Toolbar() {
  return <ReviewsToolbar state={useReviewTableState()} total={3} />;
}

describe("selected controls", () => {
  it.each([...MACHINE_TYPES, null])("machine choice: %s", (value) => {
    renderWithProviders(
      <MachinePicker
        label="machine"
        value={value}
        onChange={() => {}}
        allowNone
        noneLabel="None"
      />,
    );
    expectTinted(screen.getByRole("radio", { checked: true }));
  });

  it("date and score filters", () => {
    renderWithProviders(<Toolbar />);
    fireEvent.click(screen.getByRole("button", { name: "Date" }));
    fireEvent.click(screen.getByRole("radio", { name: "Last 7 days" }));
    expectTinted(screen.getByRole("radio", { checked: true }));
    expectTinted(screen.getByRole("button", { name: "Last 7 days", hidden: true }));
    const score = screen.getByRole("button", { name: /^Score/, hidden: true });
    fireEvent.click(score);
    expectTinted(score);
  });

  it.each([
    ["songs", <Songs key="s" />],
    ["artists", <Artists key="a" />],
  ])("favourites filter of %s", async (_name, page) => {
    renderWithProviders(page);
    const filter = await screen.findByRole("button", { name: "Favourites" });
    fireEvent.click(filter);
    expect(filter).toHaveAttribute("aria-pressed", "true");
    expectTinted(filter);
  });

  it("the song that is playing", () => {
    renderWithProviders(<PlayButton track={{ url: "https://youtu.be/aaaaaaaaaaa", title: "x" }} />);
    const play = screen.getByRole("button", { name: "Play: x" });
    fireEvent.click(play);
    expect(play).toHaveAttribute("aria-pressed", "true");
    expectTinted(play);
  });

  it("the dark mode switch", () => {
    localStorage.setItem("theme", "dark");
    renderWithProviders(<ThemeToggle />);
    const toggle = screen.getByRole("switch");
    expect(toggle).toBeChecked();
    expectTinted(toggle);
    localStorage.removeItem("theme");
    document.documentElement.className = "";
  });
});
