import {
  ApolloClient,
  ApolloError,
  ApolloLink,
  gql,
  InMemoryCache,
  Observable,
  useQuery,
} from "@apollo/client";
import { ApolloProvider } from "@apollo/client/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { CHANGE_EMAIL, ME } from "@/graphql/account";
import { createApolloClient, sessionEvents } from "@/lib/apollo";
import { leavePage } from "@/lib/accountPage";
import { AuthProvider, useAuth } from "./AuthContext";
import { ThemeProvider } from "./ThemeContext";
import AccountGate from "@/components/auth/AccountGate";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { EmailCard } from "@/components/profile/AccountCards";
import ResetPassword from "@/pages/auth/ResetPassword";
import { renderWithProviders, serverInfoMock, testUser } from "@/test/utils";

vi.mock("@/lib/accountPage", async (original) => ({
  ...(await original<typeof import("@/lib/accountPage")>()),
  leavePage: vi.fn(),
}));

const LIBRARY = gql`
  query Library {
    probe
  }
`;

function LocationProbe() {
  const loc = useLocation();
  return <output data-testid="loc">{loc.pathname + loc.search}</output>;
}

function LoadingProbe() {
  const { loading, unavailable, user } = useAuth();
  return (
    <output data-testid="auth-state">{`${loading}:${unavailable}:${user ? user.id : "none"}`}</output>
  );
}

describe("AuthContext & ProtectedRoute network outage handling", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows degraded Retry UI instead of infinite spinner or redirecting to /login when ME fails", async () => {
    let attempts = 0;
    const flakyLink = new ApolloLink(
      () =>
        new Observable((observer) => {
          attempts++;
          if (attempts === 1) {
            queueMicrotask(() => observer.error(new Error("Service temporarily unavailable")));
          } else {
            queueMicrotask(() => {
              observer.next({ data: { me: testUser } });
              observer.complete();
            });
          }
        }),
    );
    const client = new ApolloClient({ link: flakyLink, cache: new InMemoryCache() });

    render(
      <ApolloProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <Routes>
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <div>secret-dashboard</div>
                  </ProtectedRoute>
                }
              />
              <Route path="/login" element={<div>login-page</div>} />
            </Routes>
            <LocationProbe />
            <LoadingProbe />
          </MemoryRouter>
        </AuthProvider>
      </ApolloProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("auth-state")).toHaveTextContent("false:true:none"),
    );
    expect(screen.queryByText("login-page")).not.toBeInTheDocument();
    expect(screen.getByTestId("loc")).toHaveTextContent("/dashboard");
    const alert = screen.getByRole("alert");
    expect(alert).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByText("secret-dashboard")).toBeInTheDocument());
    expect(attempts).toBeGreaterThanOrEqual(2);
  });

  it("emits unavailable on HTTP 500 and GraphQL INTERNAL_SERVER_ERROR for ME", async () => {
    const unavailable = vi.fn();
    const off = sessionEvents.on("unavailable", unavailable);
    try {
      const client = createApolloClient();
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response("boom", { status: 500, headers: { "Content-Type": "text/plain" } }),
      );
      await expect(client.query({ query: ME, fetchPolicy: "network-only" })).rejects.toThrow();

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            errors: [{ message: "db down", extensions: { code: "INTERNAL_SERVER_ERROR" } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      await expect(client.query({ query: ME, fetchPolicy: "network-only" })).rejects.toThrow();
      expect(unavailable).toHaveBeenCalledTimes(2);
    } finally {
      off();
    }
  });
});

describe("ResetPassword token URL hygiene", () => {
  it("strips ?token= from the URL immediately while keeping the reset form active", async () => {
    renderWithProviders(
      <>
        <ResetPassword />
        <LocationProbe />
      </>,
      [],
      "/reset-password?token=secret-reset-token",
    );

    await waitFor(() => expect(screen.getByTestId("loc")).toHaveTextContent(/^\/reset-password$/));
    expect(screen.getByRole("button", { name: /reset|update|save|password/i })).toBeInTheDocument();
  });
});

describe("EmailCard Google-only confirmation persistence", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits a toast when verificationSent is true for a googleOnly account", async () => {
    const toastSpy = vi.spyOn(toast, "success").mockImplementation(() => "");
    const onMethodsChange = vi.fn();
    renderWithProviders(
      <EmailCard user={testUser} googleOnly onMethodsChange={onMethodsChange} />,
      [
        serverInfoMock({ mailEnabled: true }),
        {
          request: {
            query: CHANGE_EMAIL,
            variables: { newEmail: "new@example.com", password: null },
          },
          result: {
            data: {
              changeEmail: {
                __typename: "ChangeEmailResult",
                verificationSent: true,
                user: testUser,
              },
            },
          },
        },
      ],
      "/profile",
    );

    const input = await screen.findByLabelText("New address");
    fireEvent.change(input, { target: { value: "new@example.com" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => expect(onMethodsChange).toHaveBeenCalledTimes(1));
    expect(toastSpy).toHaveBeenCalledWith(expect.stringContaining("new@example.com"));
  });
});

describe("One page load, one account", () => {
  const other = { ...testUser, id: "u2", email: "hanako@example.com", name: "花子" };
  const leave = vi.mocked(leavePage);
  type Answer = "ok" | "error" | "false" | "never" | "changed";

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    leave.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.style.visibility = "";
  });

  /** A signed-in page with a private query and a text field, on a server the test controls. */
  function setup(
    start: Partial<{ user: typeof testUser | null; logout: Answer; down: boolean }> = {},
    path = "/reviews",
  ) {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const server = {
      user: testUser as typeof testUser | null,
      logout: "ok" as Answer,
      down: false,
      ...start,
    };
    const calls: string[] = [];
    const logoutFor: (string | undefined)[] = [];
    const link = new ApolloLink(
      (operation) =>
        new Observable((observer) => {
          const { operationName } = operation;
          calls.push(operationName);
          const context = operation.getContext() as {
            headers?: Record<string, string>;
            fetchOptions?: { signal?: AbortSignal };
          };
          if (operationName === "Logout") logoutFor.push(context.headers?.["X-MyUta-User"]);
          context.fetchOptions?.signal?.addEventListener("abort", () =>
            observer.error(new Error("aborted")),
          );
          const answer = (data: Record<string, unknown>) => {
            observer.next({ data });
            observer.complete();
          };
          queueMicrotask(() => {
            if (server.down) observer.error(new Error("offline"));
            else if (operationName === "Logout") {
              if (server.logout === "error") observer.error(new Error("offline"));
              else if (server.logout === "changed")
                observer.error(
                  new ApolloError({
                    graphQLErrors: [
                      { message: "x", extensions: { reason: "ACCOUNT_CHANGED" } } as never,
                    ],
                  }),
                );
              else if (server.logout !== "never") {
                if (server.logout === "ok") server.user = null;
                answer({ logout: server.logout === "ok" });
              }
            } else if (operationName === "Me") answer({ me: server.user });
            else answer({ probe: `library of ${server.user?.name ?? "nobody"}` });
          });
        }),
    );
    const client = new ApolloClient({ link, cache: new InMemoryCache() });
    function Page() {
      const { user, logout, signedIn, sessionExpired } = useAuth();
      const { data } = useQuery<{ probe: string }>(LIBRARY);
      return (
        <>
          <p>{`signed in as ${user?.name}`}</p>
          <p>{data?.probe}</p>
          <output data-testid="expired">{String(sessionExpired)}</output>
          <input aria-label="notes" />
          <button onClick={() => void logout()}>log out</button>
          <button onClick={() => void signedIn(other)}>switch</button>
          <button onClick={() => void signedIn(testUser)}>sign in again</button>
        </>
      );
    }
    const view = render(
      <ApolloProvider client={client}>
        <ThemeProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route element={<AccountGate />}>
                  <Route
                    path="/reviews"
                    element={
                      <ProtectedRoute>
                        <Page />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/login" element={<div>login-page</div>} />
                  <Route path="/reset-password" element={<div>reset-page</div>} />
                </Route>
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ThemeProvider>
      </ApolloProvider>,
    );
    return { server, calls, logoutFor, view };
  }
  const ready = () => screen.findByText("library of 太郎");
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const inOtherTab = (marker: string) => {
    localStorage.setItem("myuta-account", marker);
    window.dispatchEvent(new StorageEvent("storage", { key: "myuta-account", newValue: marker }));
  };

  it("hides everything while signing out and loads the login page once it is confirmed", async () => {
    setup();
    await ready();
    click("log out");
    expect(screen.getByRole("status")).toHaveTextContent("Logging out");
    expect(screen.queryByText(/太郎/)).not.toBeInTheDocument();
    expect(leave).not.toHaveBeenCalled();
    await waitFor(() => expect(leave).toHaveBeenCalledWith("/login"));
    expect(localStorage.getItem("myuta-account")).toBe("");
    expect(sessionStorage.getItem("myuta-signing-out")).toBeNull();
  });

  it.each(["error", "false"] as const)(
    "never looks signed out when the server did not confirm it (%s)",
    async (answer) => {
      const { server } = setup({ logout: answer });
      await ready();
      click("log out");
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "anyone using this browser can open your account",
      );
      expect(
        screen.getByRole("heading", { name: "You are still signed in on this browser" }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/太郎/)).not.toBeInTheDocument();
      expect(leave).not.toHaveBeenCalled();

      click("Log out again"); // still failing: the screen stays
      await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
      expect(leave).not.toHaveBeenCalled();

      server.logout = "ok";
      click("Log out again");
      await waitFor(() => expect(leave).toHaveBeenCalledWith("/login"));
    },
  );

  it("says so after ten seconds without an answer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setup({ logout: "never" });
      await ready();
      click("log out");
      await act(() => vi.advanceTimersByTimeAsync(9_000));
      expect(screen.getByRole("status")).toHaveTextContent("Logging out");
      await act(() => vi.advanceTimersByTimeAsync(1_100));
      expect(screen.getByRole("alert")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes back to the account on request, or leaves if the session is gone after all", async () => {
    const { server } = setup({ logout: "error" });
    await ready();
    click("log out");
    await screen.findByRole("alert");
    click("Go back to my account");
    expect(await screen.findByText("signed in as 太郎")).toBeInTheDocument();
    expect(sessionStorage.getItem("myuta-signing-out")).toBeNull();
    expect(leave).not.toHaveBeenCalled();

    click("log out");
    await screen.findByRole("alert");
    server.user = null; // the first request had arrived, only its answer was lost
    click("Go back to my account");
    await waitFor(() => expect(leave).toHaveBeenCalledWith("/login"));
  });

  it.each(["/reviews", "/login"])(
    "keeps the warning on %s after a reload, even while the server is down",
    async (path) => {
      sessionStorage.setItem("myuta-signing-out", "u1");
      const { server, calls, logoutFor } = setup({ down: true }, path);
      expect(await screen.findByRole("alert")).toHaveTextContent("anyone using this browser");
      expect(screen.queryByText("login-page")).not.toBeInTheDocument();
      expect(calls).not.toContain("Library");
      expect(logoutFor).toEqual(["u1"]); // never somebody else's session

      server.down = false;
      click("Log out again");
      await waitFor(() => expect(leave).toHaveBeenCalledWith("/login"));
    },
  );

  it("goes to a private page, never a sign-in form, when it cannot check who is signed in", async () => {
    sessionStorage.setItem("myuta-signing-out", "u1");
    setup({ down: true }, "/login");
    await screen.findByRole("alert");
    click("Go back to my account");
    await waitFor(() => expect(leave).toHaveBeenCalledWith("/dashboard"));
    expect(screen.queryByText("login-page")).not.toBeInTheDocument();
  });

  it("tells the other tabs when only the answer to the sign-out was lost", async () => {
    sessionStorage.setItem("myuta-signing-out", "u1");
    localStorage.setItem("myuta-account", "u1");
    setup({ user: null }); // the server has ended the session, a reload finds out
    await waitFor(() => expect(leave).toHaveBeenCalledWith("/login"));
    expect(localStorage.getItem("myuta-account")).toBe("");
    expect(sessionStorage.getItem("myuta-signing-out")).toBeNull();
  });

  it("never signs out somebody else who signed in meanwhile", async () => {
    sessionStorage.setItem("myuta-signing-out", "u1");
    setup({ user: other, logout: "changed" });
    await waitFor(() => expect(leave).toHaveBeenCalledWith("/dashboard"));
    expect(sessionStorage.getItem("myuta-signing-out")).toBeNull();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("leaves public pages alone and checks when a private page opens", async () => {
    localStorage.setItem("myuta-account", "u1");
    const { view } = setup({}, "/reset-password");
    await screen.findByText("reset-page");
    inOtherTab("");
    sessionEvents.emit("switched");
    window.dispatchEvent(new Event("pagehide"));
    expect(leave).not.toHaveBeenCalled();
    expect(document.documentElement.style.visibility).toBe("");
    view.unmount();
  });

  it("follows a sign-out or another sign-in in a different tab", async () => {
    setup();
    await ready();
    inOtherTab("u1");
    expect(leave).not.toHaveBeenCalled();
    inOtherTab("");
    expect(leave).toHaveBeenLastCalledWith("/login");
    inOtherTab("u2");
    expect(leave).toHaveBeenLastCalledWith("/dashboard");
    expect(sessionStorage.getItem("myuta-switched")).toBe("1");
  });

  it("checks again when a sleeping tab becomes visible", async () => {
    setup();
    await ready();
    localStorage.setItem("myuta-account", "u2"); // no storage event arrived
    document.dispatchEvent(new Event("visibilitychange"));
    expect(leave).toHaveBeenLastCalledWith("/dashboard");
  });

  it("keeps the page and its text when storage says nothing", async () => {
    setup();
    await ready();
    fireEvent.change(screen.getByLabelText("notes"), { target: { value: "long note" } });
    localStorage.removeItem("myuta-account");
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(leave).not.toHaveBeenCalled();
    expect(screen.getByLabelText("notes")).toHaveValue("long note");
  });

  it("restores a page from the back/forward cache only for the same account", async () => {
    const root = document.documentElement;
    const restore = () => {
      const e = new Event("pageshow") as Event & { persisted: boolean };
      Object.defineProperty(e, "persisted", { value: true });
      window.dispatchEvent(e);
    };
    setup();
    await ready();
    window.dispatchEvent(new Event("pagehide"));
    expect(root.style.visibility).toBe("hidden");
    restore();
    expect(leave).not.toHaveBeenCalled();
    expect(root.style.visibility).toBe("");

    window.dispatchEvent(new Event("pagehide"));
    localStorage.setItem("myuta-account", "");
    restore();
    expect(leave).toHaveBeenLastCalledWith("/login");

    // an older page of the same tab while a sign-out is unconfirmed, or storage is blocked
    localStorage.setItem("myuta-account", "u1");
    sessionStorage.setItem("myuta-signing-out", "u1");
    restore();
    expect(leave).toHaveBeenLastCalledWith("/");
    sessionStorage.clear();
    leave.mockClear();
    localStorage.removeItem("myuta-account");
    restore();
    expect(leave).toHaveBeenLastCalledWith("/");
  });

  it("loads the page again when the server says another account is signed in", async () => {
    setup();
    await ready();
    sessionEvents.emit("switched");
    expect(leave).toHaveBeenCalledWith("/dashboard");
  });

  it("does not trust its own answer when another tab signed in meanwhile", async () => {
    setup();
    localStorage.setItem("myuta-account", "u2"); // written while Me was on its way
    await waitFor(() => expect(leave).toHaveBeenCalled());
    expect(localStorage.getItem("myuta-account")).toBe("u2");
  });

  it("says whose account it is after a switch", async () => {
    const info = vi.spyOn(toast, "info").mockImplementation(() => "");
    sessionStorage.setItem("myuta-switched", "1");
    setup();
    await ready();
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0]![0]).toContain("signed in as 太郎");
    expect(sessionStorage.getItem("myuta-switched")).toBeNull();
  });

  it("starts over when somebody else signs in on the re-login dialog", async () => {
    setup();
    await ready();
    click("switch");
    expect(leave).toHaveBeenCalledWith("/dashboard");
    expect(screen.queryByText("signed in as 花子")).not.toBeInTheDocument();
    expect(localStorage.getItem("myuta-account")).toBe("u2");
  });

  it("keeps what was typed when the session expires and the same account signs in again", async () => {
    setup();
    await ready();
    fireEvent.change(screen.getByLabelText("notes"), { target: { value: "long note" } });
    sessionEvents.emit("expired");
    await waitFor(() => expect(screen.getByTestId("expired")).toHaveTextContent("true"));
    click("sign in again");
    await waitFor(() => expect(screen.getByTestId("expired")).toHaveTextContent("false"));
    expect(leave).not.toHaveBeenCalled();
    expect(screen.getByLabelText("notes")).toHaveValue("long note");
  });
});
