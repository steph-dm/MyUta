import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useApolloClient, useMutation, useQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { LOGOUT, ME } from "@/graphql/account";
import type { UserFieldsFragment } from "@/gql/graphql";
import {
  accountMarker,
  currentPath,
  hidePage,
  isAccountMarker,
  leavePage,
  noteAccountSwitch,
  setAccountMarker,
  setUnconfirmedSignOut,
  showPage,
  takeAccountSwitchNote,
  unconfirmedSignOut,
} from "@/lib/accountPage";
import { sessionEvents } from "@/lib/apollo";
import { trackEvent } from "@/lib/analytics";

export type SignOutPhase = "pending" | "failed";

/** A sign-out that takes longer counts as failed, so the user is not left guessing. */
const SIGN_OUT_TIMEOUT_MS = 10_000;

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
  /** Ends the session. The login page appears only once the server has confirmed it. */
  logout: () => Promise<void>;
  /** For actions that already ended the session on the server. */
  signedOut: () => void;
  /** Set while a sign-out is not confirmed: running, or failed and still signed in. */
  signOut: SignOutPhase | null;
  /** Gives up on a failed sign-out and shows the account again. */
  staySignedIn: () => Promise<void>;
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

  // --- one page load, one account (see lib/accountPage.ts) ---

  const [markerAtStart] = useState(accountMarker);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const marker = accountMarker();
    // Another tab signed in or out while this one was still asking who is signed in.
    if (marker !== markerAtStart && marker !== userId) leavePage(currentPath());
    else setAccountMarker(userId);
  }, [userId, markerAtStart]);

  useEffect(() => {
    const leaveForNewAccount = () => {
      noteAccountSwitch();
      leavePage("/dashboard");
    };
    const compare = () => {
      const shown = client.cache.readQuery({ query: ME })?.me?.id;
      const marker = accountMarker();
      // null: storage is blocked or was cleared, which says nothing about the session
      if (!shown || marker === null || marker === shown) return;
      if (marker === "") leavePage("/login");
      else leaveForNewAccount();
    };
    const onStorage = (e: StorageEvent) => {
      if (isAccountMarker(e.key)) compare();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") compare();
    };
    // The back/forward cache restores a page exactly as it was left. It goes in hidden and
    // is shown again only if the same account is still signed in.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        compare();
        if (accountMarker() === null) leavePage(currentPath());
      }
      showPage();
    };
    const off = sessionEvents.on("switched", leaveForNewAccount);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", hidePage);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      off();
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", hidePage);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [client]);

  const userName = user?.name;
  useEffect(() => {
    if (userName !== undefined && takeAccountSwitchNote())
      toast.info(t("common:session.switched", { name: userName }), { duration: 10_000 });
  }, [userName, t]);

  const signedIn = useCallback(
    async (u: UserFieldsFragment) => {
      const previous = client.cache.readQuery({ query: ME })?.me;
      setAccountMarker(u.id);
      if (previous && previous.id !== u.id) {
        leavePage("/dashboard");
        return;
      }
      setSessionExpired(false);
      client.cache.writeQuery({ query: ME, data: { me: u } });
      if (previous) {
        await client.reFetchObservableQueries(); // same account after expiry: refresh the page data
      }
    },
    [client],
  );

  // --- signing out ---

  const [signOutState, setSignOutState] = useState<{ id: string; phase: SignOutPhase } | null>(
    () => {
      const id = unconfirmedSignOut();
      return id ? { id, phase: "pending" } : null;
    },
  );
  // Tied to the account, so somebody else who signs in never sees it.
  const signOut = signOutState && signOutState.id === userId ? signOutState.phase : null;

  const signedOut = useCallback(() => {
    setUnconfirmedSignOut(null);
    setAccountMarker("");
    leavePage("/login");
  }, []);

  /** Resolves to false when the server did not confirm the sign-out. */
  const endSession = useCallback(async () => {
    try {
      const { data: d } = await logoutMutation({
        context: { fetchOptions: { signal: AbortSignal.timeout?.(SIGN_OUT_TIMEOUT_MS) } },
      });
      if (!d?.logout) return false;
    } catch (err: unknown) {
      console.warn("logout_failed", { error: String(err) });
      return false;
    }
    signedOut();
    return true;
  }, [logoutMutation, signedOut]);

  const logout = useCallback(async () => {
    const id = client.cache.readQuery({ query: ME })?.me?.id;
    if (!id) return;
    trackEvent({ name: "logout" });
    setUnconfirmedSignOut(id);
    setSignOutState({ id, phase: "pending" });
    if (!(await endSession())) setSignOutState({ id, phase: "failed" });
  }, [client, endSession]);

  const staySignedIn = useCallback(async () => {
    try {
      // After a timeout the server may have signed us out after all.
      const { data: d } = await client.query({
        query: ME,
        fetchPolicy: "no-cache",
        context: { queryDeduplication: false },
      });
      if (!d.me) {
        signedOut();
        return;
      }
    } catch (err: unknown) {
      console.warn("session_check_failed", { error: String(err) });
    }
    setUnconfirmedSignOut(null);
    setSignOutState(null);
  }, [client, signedOut]);

  // A reload while signing out: carry on, unless somebody else is signed in by now.
  const resumed = useRef(false);
  const known = data !== undefined;
  useEffect(() => {
    if (!known || resumed.current) return;
    resumed.current = true;
    const id = unconfirmedSignOut();
    if (!id) return;
    if (id !== userId) {
      setUnconfirmedSignOut(null);
      return;
    }
    void endSession().then((confirmed) => {
      if (!confirmed) setSignOutState({ id, phase: "failed" });
    });
  }, [known, userId, endSession]);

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
      signedOut,
      signOut,
      staySignedIn,
    }),
    [
      user,
      loading,
      error,
      data,
      unavailable,
      sessionExpired,
      retry,
      signedIn,
      logout,
      signedOut,
      signOut,
      staySignedIn,
    ],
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
