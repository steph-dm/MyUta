import { StrictMode } from "react";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/utils";
import AttachedImage from "./AttachedImage";

describe("AttachedImage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps a live object URL under React StrictMode and revokes it on unmount", () => {
    const live = new Set<string>();
    let seq = 0;
    const createSpy = vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      const url = `blob:test/${++seq}`;
      live.add(url);
      return url;
    });
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => {
      live.delete(url);
    });

    const file = new File([new Uint8Array([1, 2, 3])], "result.png", { type: "image/png" });
    const { unmount } = renderWithProviders(
      <StrictMode>
        <AttachedImage
          file={file}
          status="attached"
          canRead
          onRead={() => undefined}
          onRemove={() => undefined}
        />
      </StrictMode>,
    );

    const img = screen.getByRole("img", { name: "Preview of result.png" });
    const src = img.getAttribute("src");
    expect(src).toMatch(/^blob:test\/\d+$/);
    // The active src must not have been revoked by StrictMode's simulated cleanup.
    expect(live.has(src!)).toBe(true);
    expect(createSpy).toHaveBeenCalled();

    unmount();
    expect(live.size).toBe(0);
    expect(revokeSpy).toHaveBeenCalledWith(src);
  });
});
