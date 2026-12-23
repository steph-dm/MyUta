import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useApolloClient, useMutation, useQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { LOGOUT, ME } from "@/graphql/account";
import type { UserFieldsFragment } from "@/gql/graphql";
import { sessionEvents } from "@/lib/apollo";
import { trackEvent } from "@/lib/analytics";

interface AuthContextValue {
  user: UserFieldsFragment | null;
  loading: boolean;
  /** True when initial ME bootstrap failed (network, 500, or service unavailable). */
  unavailable: boolean;
  /** True when a request found the session expired while the user was signed in. */
  sessionExpired: boolean;
  /** Re-runs ME after a cold-boot outage. */
  retry: () => Promise<void>;
  /** Called after a successful login/registration/re-login. */
  signedIn: (user: UserFieldsFragment) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useApolloClient();
  const { i18n, t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(ME, {
    fetchPolicy: "network-only",
    nextFetchPolicy: "cache-first",
  });
  const [logoutMutation] = useMutation(LOGOUT);
  const [sessionExpired, setSessionExpired] = useState(false);
  const user = data?.me ?? null;

  // The profile language wins over the browser default once signed in.
  useEffect(() => {
    if (user?.language && !i18n.resolvedLanguage?.startsWith(user.language)) {
      void i18n.changeLanguage(user.language);
    }
  }, [user?.language, i18n]);

  useEffect(
    () =>
      sessionEvents.on("expired", () => {
        if (client.cache.readQuery({ query: ME })?.me) setSessionExpired(true);
      }),
    [client],
  );

  useEffect(() => {
    let last = 0;
    return sessionEvents.on("unavailable", () => {
      if (Date.now() - last > 10_000) {
        last = Date.now();
        toast.error(t("common:session.unavailable"), { id: "service-unavailable" });
      }
    });
  }, [t]);

  const signedIn = useCallback(
    async (u: UserFieldsFragment) => {
      const previous = client.cache.readQuery({ query: ME })?.me;
      setSessionExpired(false);
      if (previous && previous.id !== u.id) {
        await client.cache.reset(); // another account: drop the old data (see logout)
      }
      client.cache.writeQuery({ query: ME, data: { me: u } });
      if (previous?.id === u.id) {
        await client.reFetchObservableQueries(); // same account after expiry: refresh the page data
      }
    },
    [client],
  );

  const logout = useCallback(async () => {
    trackEvent({ name: "logout" });
    try {
      await logoutMutation();
    } finally {
      setSessionExpired(false);
      // Not clearStore(): it also drops the cache watches, so the UI would never hear about
      // the write below and would keep showing the signed-out account (Apollo 3.14).
      await client.cache.reset();
      client.cache.writeQuery({ query: ME, data: { me: null } });
    }
  }, [client, logoutMutation]);

  const retry = useCallback(async () => {
    try {
      await refetch();
    } catch (err: unknown) {
      console.warn("auth_retry_failed", { error: String(err) });
    }
  }, [refetch]);

  const unavailable = !!error && !data;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      // Stop spinning once ME errors so ProtectedRoute can show the degraded Retry UI.
      loading: loading && !data && !error,
      unavailable,
      sessionExpired,
      retry,
      signedIn,
      logout,
    }),
    [user, loading, error, data, unavailable, sessionExpired, retry, signedIn, logout],
  );

  useEffect(() => {
    if (!unavailable) return;
    const id = window.setInterval(() => {
      void retry();
    }, 5000);
    return () => window.clearInterval(id);
  }, [unavailable, retry]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
