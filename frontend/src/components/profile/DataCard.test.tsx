import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadBlob } from "@/lib/download";
import { toast } from "@/lib/toast";
import { renderWithProviders } from "@/test/utils";
import DataCard from "./DataCard";

const page = vi.hoisted(() => ({ left: false }));
vi.mock("@/lib/accountPage", async (orig) => ({
  ...(await orig<typeof import("@/lib/accountPage")>()),
  pageLeft: () => page.left,
}));
vi.mock("@/lib/download", async (orig) => ({
  ...(await orig<typeof import("@/lib/download")>()),
  downloadBlob: vi.fn(),
}));

describe("exporting the data", () => {
  afterEach(() => {
    page.left = false;
    vi.mocked(downloadBlob).mockClear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  /** Starts an export whose answer comes when the returned function is called. */
  async function startExport() {
    let answer!: (r: Response) => void;
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (answer = resolve)));
    renderWithProviders(<DataCard />);
    const button = await screen.findByRole("button", { name: "JSON" });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    return async (r: Response) => {
      answer(r);
      await waitFor(() => expect(button).toBeEnabled());
    };
  }

  it("saves the file", async () => {
    const finish = await startExport();
    await finish(new Response("{}"));
    expect(downloadBlob).toHaveBeenCalledTimes(1);
  });

  it("does not save it when the account was signed out meanwhile", async () => {
    const finish = await startExport();
    page.left = true;
    await finish(new Response("{}"));
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("says that it was the export that failed", async () => {
    const error = vi.spyOn(toast, "error").mockReturnValue();
    const finish = await startExport();
    await finish(new Response("", { status: 503 }));
    expect(error.mock.calls).toEqual([
      ["Export failed. The service is temporarily unavailable. Please retry."],
    ]);
  });
});
