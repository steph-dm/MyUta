import { lazy, Suspense, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { page, preloadCurrent } from "./router-preload";

/** Opens a lazily loaded page with an ordinary state update, as the sign-in check does. */
function openLater(load: ReturnType<typeof page>) {
  const Page = lazy(load);
  const placeholder = vi.fn();
  const Placeholder = () => {
    placeholder();
    return <p>loading</p>;
  };
  const Gate = () => {
    const [open, setOpen] = useState(false);
    if (!open) return <button onClick={() => setOpen(true)}>open</button>;
    return (
      <Suspense fallback={<Placeholder />}>
        <Page />
      </Suspense>
    );
  };
  render(<Gate />);
  return placeholder;
}

describe("a page whose code is loaded already", () => {
  it("is drawn at once, without its placeholder", async () => {
    const load = page(async () => ({ default: () => <p>the page</p> }));
    await load();
    const placeholder = openLater(load);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("the page")).toBeInTheDocument();
    expect(placeholder).not.toHaveBeenCalled();
  });

  it("asks again after a failure", async () => {
    const load = vi
      .fn(async () => ({ default: () => <p>the page</p> }))
      .mockRejectedValueOnce(new Error("404"));
    const remembered = page(load);
    await expect(remembered()).rejects.toThrow("404");
    const placeholder = openLater(remembered);
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(await screen.findByText("the page")).toBeInTheDocument();
    expect(placeholder).toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("preloadCurrent", () => {
  const asked = vi.hoisted(() => [] as string[]);
  const fake = vi.hoisted(() => (name: string) => () => {
    asked.push(name);
    return { default: () => null };
  });
  vi.mock("@/components/layout/AppLayout", fake("layout"));
  vi.mock("@/pages/Reviews", fake("takes"));
  vi.mock("@/pages/SongDetail", fake("song"));
  vi.mock("@/pages/ArtistDetail", fake("artist"));
  vi.mock("@/pages/auth/Login", fake("login"));
  vi.mock("@/pages/NotFound", fake("not found"));

  // the layout is asked for once and then remembered
  it.each([
    ["/login", ["login"]],
    ["/nowhere/at/all", ["not found"]],
    ["/reviews/", ["layout", "takes"]],
    ["/songs/1", ["song"]],
    ["/artists/1", ["artist"]],
  ])("%s", async (path, files) => {
    asked.length = 0;
    preloadCurrent(path);
    await vi.waitFor(() => expect([...asked].sort()).toEqual([...files].sort()));
  });
});
