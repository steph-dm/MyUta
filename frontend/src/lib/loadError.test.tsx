import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ME } from "@/graphql/account";
import { DASHBOARD, DELETE_REVIEWS, REVIEWS } from "@/graphql/reviews";
import { ErrorState } from "@/components/shared/chrome";
import Toasts from "@/components/shared/Toasts";
import { renderWithProviders, testUser } from "@/test/utils";
import { createApolloClient, noteChange, OWN_MESSAGE } from "./apollo";
import { OpenLayer } from "./layers";
import { loadFailed, loadSucceeded, setSignedInCheck } from "./loadError";
import { toast } from "./toast";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const serverError = () =>
  json({ errors: [{ message: "x", extensions: { code: "INTERNAL_SERVER_ERROR" } }] });
const takes = { data: { reviews: { __typename: "ReviewPage", totalCount: 0, items: [] } } };

describe("a failed load", () => {
  const answers = vi.fn<(operation: string) => Response | Promise<Response>>();
  let client: ReturnType<typeof createApolloClient>;
  let said: string[] = [];
  let start = Date.now();

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime((start += 60_000)); // or the last test's message counts as just said
    said = [];
    // what a user reads: the text at the moment the message appears
    vi.spyOn(toast, "error").mockImplementation((text) => {
      const now = typeof text === "function" ? text() : text;
      if (now) said.push(now);
    });
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) =>
      answers((JSON.parse(String(init.body)) as { operationName: string }).operationName),
    );
    client = createApolloClient();
    client.cache.writeQuery({ query: ME, data: { me: testUser } });
    setSignedInCheck(() => true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const load = (query: typeof DASHBOARD | typeof REVIEWS = DASHBOARD, context = {}) =>
    client.query({ query, context, fetchPolicy: "network-only" }).catch(() => undefined);

  it.each([
    ["HTTP 500", () => new Response("<html>", { status: 500 })],
    ["HTTP 502", () => new Response("<html>", { status: 502 })],
    ["HTTP 503", () => new Response("<html>", { status: 503 })],
    ["HTTP 504", () => new Response("<html>", { status: 504 })],
    [
      "HTTP 429",
      () => json({ errors: [{ message: "x", extensions: { code: "RATE_LIMITED" } }] }, 429),
    ],
    ["INTERNAL_SERVER_ERROR", serverError],
    ["no connection", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("is told by name, whatever the reason: %s", async (_name, answer) => {
    answers.mockImplementation(answer);
    await load();
    await pass(400);
    expect(said).toEqual(["Could not update: Statistics. What you see may be out of date."]);
  });

  it("is one message when several fail together", async () => {
    answers.mockImplementation(serverError);
    await Promise.all([load(REVIEWS), load()]);
    await pass(400);
    expect(said).toEqual(["Could not update: Takes, Statistics. What you see may be out of date."]);
  });

  it("is told even if it has no name on the page", async () => {
    answers.mockImplementation(() => new Response("boom", { status: 500 }));
    await client.query({ query: ME, fetchPolicy: "network-only" }).catch(() => undefined);
    await pass(400);
    expect(said).toEqual(["Could not update: some of the data. What you see may be out of date."]);
  });

  it("does not name what failed some time ago", async () => {
    answers.mockImplementation(serverError);
    await load(REVIEWS);
    await pass(400);
    await load();
    await pass(400);
    expect(said[1]).toBe("Could not update: Statistics. What you see may be out of date.");
  });

  it("is left to whoever says so, to the sign-in dialog, and to the form that changes something", async () => {
    answers.mockImplementation(serverError);
    await load(DASHBOARD, OWN_MESSAGE);
    await client
      .mutate({ mutation: DELETE_REVIEWS, variables: { ids: ["r1"] } })
      .catch(() => undefined);
    answers.mockImplementation(() =>
      json({ errors: [{ message: "x", extensions: { code: "UNAUTHENTICATED" } }] }),
    );
    await load();
    await pass(400);
    expect(said).toEqual([]);
  });

  it("is left to the card on the page: what failed, that the data is safe, and Retry", async () => {
    renderWithProviders(<ErrorState onRetry={() => undefined} />);
    const card = await screen.findByRole("alert");
    expect(card).toHaveTextContent("The data could not be loaded.");
    expect(card).toHaveTextContent("Your data is safe.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    answers.mockImplementation(serverError);
    await load();
    await pass(11_000);
    expect(said).toEqual([]);
  });

  it("is not repeated within ten seconds", async () => {
    answers.mockImplementation(serverError);
    for (let i = 0; i < 4; i++) {
      await load();
      await pass(2_000);
    }
    expect(said).toHaveLength(1);
    await pass(5_000);
    await load();
    await pass(400);
    expect(said).toHaveLength(2);
  });

  it("is no longer news when the same list has loaded in the meantime", async () => {
    answers.mockImplementation(serverError);
    await load();
    await pass(100);
    answers.mockImplementation(() => json(takes)); // another list says nothing about this one
    await load(REVIEWS);
    await pass(400);
    expect(said).toHaveLength(1);
    await pass(11_000);

    answers.mockImplementation(serverError);
    await load(REVIEWS);
    await pass(100);
    answers.mockImplementation(() => json(takes));
    await load(REVIEWS);
    await pass(400);
    expect(said).toHaveLength(1);
  });

  it("stays news when the same list has loaded with another filter", async () => {
    answers.mockImplementation(serverError);
    await load(REVIEWS);
    await pass(100);
    answers.mockImplementation(() => json(takes));
    await client.query({ query: REVIEWS, variables: { limit: 5 }, fetchPolicy: "network-only" });
    await pass(400);
    expect(said).toEqual(["Could not update: Takes. What you see may be out of date."]);
  });

  it("tells visitors who are not signed in that the server is the problem", async () => {
    setSignedInCheck(() => false);
    answers.mockImplementation(serverError);
    await load();
    await pass(400);
    expect(said).toEqual([
      "The server cannot be reached right now. Your data is safe; please retry in a moment.",
    ]);
  });

  describe("after a change the server has confirmed", () => {
    // the old list is on screen, the take is deleted, and the list cannot be refreshed
    const deleteTake = async () => {
      answers.mockImplementation(() => json(takes));
      const list = client
        .watchQuery({ query: REVIEWS, fetchPolicy: "cache-and-network" })
        .subscribe({ error: () => undefined });
      await pass(50);
      answers.mockImplementation((operation) =>
        operation === "DeleteReviews" ? json({ data: { deleteReviews: 1 } }) : serverError(),
      );
      await client.mutate({
        mutation: DELETE_REVIEWS,
        variables: { ids: ["r1"] },
        refetchQueries: ["Reviews"],
      });
      await pass(400);
      list.unsubscribe();
    };
    const OUTDATED = "Could not update: Takes. What you see may be out of date.";

    it("is always told: twice within ten seconds, and next to a card", async () => {
      await deleteTake();
      expect(said).toEqual([OUTDATED]);
      await deleteTake();
      expect(said).toEqual([OUTDATED, OUTDATED]);
      renderWithProviders(<ErrorState />);
      await screen.findByRole("alert");
      await deleteTake();
      expect(said).toHaveLength(3);
    });

    it("counts only for the loads that belong to the change", async () => {
      renderWithProviders(<ErrorState />);
      await screen.findByRole("alert");
      noteChange();
      await pass(10);
      answers.mockImplementation(serverError);
      await load();
      await pass(400);
      expect(said).toEqual([]);
    });
  });
});

describe("a failed load and the queue of messages", () => {
  const load = (key: string, operation = key) => loadFailed({ key, operation, afterChange: false });
  const visible = () =>
    [...document.querySelectorAll("[data-sonner-toast]:not([data-removed=true])")].map(
      (t) => t.textContent,
    );
  const page = (covered: boolean) => (
    <>
      <p>page</p>
      <Toasts />
      {covered && <OpenLayer />}
    </>
  );
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(Date.now() + 3_600_000);
    setSignedInCheck(() => false); // the page has to say so itself (AuthContext)
  });
  afterEach(async () => {
    act(() => toast.clear());
    await pass(500);
    vi.useRealTimers();
  });

  it("names everything that failed behind a dialog in one message", async () => {
    const view = renderWithProviders(page(true));
    await screen.findByText("page");
    load("Reviews");
    await pass(15_000);
    load("Dashboard");
    load("Reviews DAM", "Reviews");
    await pass(1_000);
    expect(visible()).toEqual([]);
    view.rerender(page(false));
    await pass(100);
    expect(visible()).toEqual([
      "Could not update: Takes, Statistics. What you see may be out of date.",
    ]);
    await pass(5_500);
    expect(visible()).toEqual([]);
  });

  it("says nothing when the list has loaded before the dialog closes", async () => {
    const view = renderWithProviders(page(true));
    await screen.findByText("page");
    load("Reviews");
    await pass(1_000);
    loadSucceeded("Reviews");
    view.rerender(page(false));
    await pass(1_000);
    expect(visible()).toEqual([]);
  });
});
