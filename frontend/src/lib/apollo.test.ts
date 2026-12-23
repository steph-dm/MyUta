import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOGIN, LOGOUT, ME } from "@/graphql/account";
import { DASHBOARD, DELETE_REVIEWS, EXTRACT_REVIEW } from "@/graphql/reviews";
import { testUser } from "@/test/utils";
import { createApolloClient, requestHeaders, sessionEvents } from "./apollo";
import { errorMessage } from "./errors";
import i18n from "@/i18n";
import { uploadMutation } from "./upload";

const REFUSED = {
  errors: [
    { message: "Another account", extensions: { code: "CONFLICT", reason: "ACCOUNT_CHANGED" } },
  ],
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("the account a request is made for", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const switched = vi.fn();
  const unavailable = vi.fn();
  let off: (() => void)[] = [];

  beforeEach(() => {
    fetchMock.mockReset();
    switched.mockReset();
    unavailable.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    off = [sessionEvents.on("switched", switched), sessionEvents.on("unavailable", unavailable)];
  });
  afterEach(() => {
    off.forEach((f) => f());
    vi.unstubAllGlobals();
  });

  const sent = () => new Headers(fetchMock.mock.lastCall![1]!.headers).get("X-MyUta-User");
  function signedInClient() {
    const client = createApolloClient();
    client.cache.writeQuery({ query: ME, data: { me: testUser } });
    return client;
  }

  it("is named on reads, writes, Me and Logout, but not when signing in", async () => {
    const client = signedInClient();
    fetchMock.mockImplementation(async () => json({ data: {} }));
    const run = async (p: Promise<unknown>) => {
      await p.catch(() => undefined);
      return sent();
    };
    expect(await run(client.query({ query: DASHBOARD }))).toBe("u1");
    expect(await run(client.query({ query: ME, fetchPolicy: "no-cache" }))).toBe("u1");
    expect(await run(client.mutate({ mutation: DELETE_REVIEWS, variables: { ids: [] } }))).toBe(
      "u1",
    );
    expect(await run(client.mutate({ mutation: LOGOUT }))).toBe("u1");
    const credentials = { email: "b@example.com", password: "x" };
    expect(await run(client.mutate({ mutation: LOGIN, variables: credentials }))).toBeNull();
    expect(new Headers(fetchMock.mock.lastCall![1]!.headers).get("X-MyUta-Client")).toBe("web");
  });

  it("can be named by the caller: a repeated sign-out must not hit whoever is signed in now", async () => {
    const client = signedInClient();
    fetchMock.mockImplementation(async () => json({ data: { logout: true } }));
    await client.mutate({ mutation: LOGOUT, context: { headers: { "X-MyUta-User": "u0" } } });
    expect(sent()).toBe("u0");
  });

  it("is unknown before anybody signed in", () => {
    createApolloClient();
    expect(requestHeaders()).toEqual({ "X-MyUta-Client": "web" });
  });

  it("reports a refused request as an account switch, not as an outage", async () => {
    const client = signedInClient();
    fetchMock.mockImplementation(async () => json(REFUSED, 409));
    const error: unknown = await client
      .mutate({ mutation: DELETE_REVIEWS, variables: { ids: ["r1"] } })
      .catch((e: unknown) => e);
    expect(switched).toHaveBeenCalledTimes(1);
    expect(unavailable).not.toHaveBeenCalled();
    expect(errorMessage(error, i18n.t)).toBe(
      "Another account is now signed in on this browser. Nothing was saved.",
    );
  });

  it("covers file uploads", async () => {
    signedInClient();
    fetchMock.mockImplementation(async () => json(REFUSED, 409));
    const file = new File(["x"], "score.png", { type: "image/png" });
    await expect(uploadMutation(EXTRACT_REVIEW, {}, "image", file)).rejects.toThrow();
    expect(sent()).toBe("u1");
    expect(switched).toHaveBeenCalledTimes(1);
  });

  it("leaves a failed sign-out to its own screen instead of the general outage message", async () => {
    const client = signedInClient();
    fetchMock.mockImplementation(async () => json({}, 503));
    await client.mutate({ mutation: LOGOUT }).catch(() => undefined);
    expect(unavailable).not.toHaveBeenCalled();
    await client.query({ query: DASHBOARD }).catch(() => undefined);
    expect(unavailable).toHaveBeenCalledTimes(1);
  });

  it("leaves a failed save to the form or button that started it", async () => {
    const client = signedInClient();
    fetchMock.mockImplementation(async () => json({}, 503));
    await client
      .mutate({ mutation: DELETE_REVIEWS, variables: { ids: ["r1"] } })
      .catch(() => undefined);
    expect(unavailable).not.toHaveBeenCalled();
  });

  it.each([502, 503, 504])("reports a load that ends in HTTP %i", async (status) => {
    const client = signedInClient();
    fetchMock.mockImplementation(async () => new Response("<html>", { status }));
    await client.query({ query: DASHBOARD }).catch(() => undefined);
    expect(unavailable).toHaveBeenCalledTimes(1);
  });
});
