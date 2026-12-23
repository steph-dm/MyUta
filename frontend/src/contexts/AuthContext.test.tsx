import { ApolloClient, ApolloLink, gql, InMemoryCache, Observable, useQuery } from "@apollo/client";
import { ApolloProvider } from "@apollo/client/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { CHANGE_EMAIL, ME } from "@/graphql/account";
import { createApolloClient, sessionEvents } from "@/lib/apollo";
import { AuthProvider, useAuth } from "./AuthContext";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import { EmailCard } from "@/components/profile/AccountCards";
import ResetPassword from "@/pages/auth/ResetPassword";
import { renderWithProviders, serverInfoMock, testUser } from "@/test/utils";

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

describe("Leaving an account", () => {
  const other = { ...testUser, id: "u2", email: "hanako@example.com", name: "花子" };

  /** A signed-in page with a private query and a text field, on a server whose user can change. */
  function setup() {
    const server: { user: typeof testUser | null } = { user: testUser };
    const link = new ApolloLink(
      ({ operationName }) =>
        new Observable((observer) => {
          queueMicrotask(() => {
            if (operationName === "Logout") {
              server.user = null;
              observer.next({ data: { logout: true } });
            } else if (operationName === "Me") observer.next({ data: { me: server.user } });
            else
              observer.next({
                data: { probe: `library of ${server.user?.name ?? "nobody"}` },
              });
            observer.complete();
          });
        }),
    );
    const client = new ApolloClient({ link, cache: new InMemoryCache() });
    function Page() {
      const { user, logout, signedIn } = useAuth();
      const { data } = useQuery<{ probe: string }>(LIBRARY);
      return (
        <>
          <p>{`signed in as ${user?.name}`}</p>
          <p>{data?.probe}</p>
          <input aria-label="notes" />
          <button onClick={() => void logout()}>log out</button>
          <button
            onClick={() => {
              server.user = other;
              void signedIn(other);
            }}
          >
            switch
          </button>
          <button onClick={() => void signedIn(testUser)}>sign in again</button>
        </>
      );
    }
    render(
      <ApolloProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={["/reviews"]}>
            <Routes>
              <Route
                path="/reviews"
                element={
                  <ProtectedRoute>
                    <Page />
                  </ProtectedRoute>
                }
              />
              <Route path="/login" element={<div>login-page</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ApolloProvider>,
    );
    return client;
  }

  it("logs out of the UI as well: the page and its data are gone", async () => {
    const client = setup();
    await screen.findByText("library of 太郎");
    fireEvent.click(screen.getByRole("button", { name: "log out" }));
    expect(await screen.findByText("login-page")).toBeInTheDocument();
    expect(screen.queryByText(/太郎/)).not.toBeInTheDocument();
    expect(JSON.stringify(client.cache.extract())).not.toContain("太郎");
  });

  it("shows only the new account after someone else signs in", async () => {
    setup();
    await screen.findByText("library of 太郎");
    fireEvent.change(screen.getByLabelText("notes"), { target: { value: "private" } });
    fireEvent.click(screen.getByRole("button", { name: "switch" }));
    expect(await screen.findByText("signed in as 花子")).toBeInTheDocument();
    expect(await screen.findByText("library of 花子")).toBeInTheDocument();
    expect(screen.queryByText(/太郎/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("notes")).toHaveValue("");
  });

  it("keeps what was typed when the same account signs in again", async () => {
    setup();
    await screen.findByText("library of 太郎");
    fireEvent.change(screen.getByLabelText("notes"), { target: { value: "long note" } });
    fireEvent.click(screen.getByRole("button", { name: "sign in again" }));
    await screen.findByText("library of 太郎");
    expect(screen.getByLabelText("notes")).toHaveValue("long note");
  });
});
