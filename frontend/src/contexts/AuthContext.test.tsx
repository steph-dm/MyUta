import { ApolloClient, ApolloLink, InMemoryCache, Observable } from "@apollo/client";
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
