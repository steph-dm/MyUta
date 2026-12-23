import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import DataCard from "@/components/profile/DataCard";
import { sessionEvents } from "@/lib/apollo";
import { renderWithProviders } from "@/test/utils";
import { GoogleLogin } from "./Google";

const refused = () =>
  new Response(JSON.stringify({ errors: [{ extensions: { reason: "ACCOUNT_CHANGED" } }] }), {
    status: 409,
  });

describe("requests outside GraphQL from a page of another account", () => {
  const switched = vi.fn();
  let off = () => {};
  beforeEach(() => {
    switched.mockClear();
    off = sessionEvents.on("switched", switched);
  });
  afterEach(() => {
    off();
    vi.unstubAllGlobals();
  });

  it("are recognised for the Google endpoint", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => refused()),
    );
    renderWithProviders(<GoogleLogin next="/dashboard" />);
    await waitFor(() => expect(switched).toHaveBeenCalled());
  });

  it("are recognised for the export", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => refused()),
    );
    renderWithProviders(<DataCard />);
    fireEvent.click(await screen.findByRole("button", { name: "JSON" }));
    await waitFor(() => expect(switched).toHaveBeenCalled());
  });
});
