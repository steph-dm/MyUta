import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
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
import { sessionEvents, USER_HEADER } from "@/lib/apollo";
import { errorReason } from "@/lib/errors";
import { loadErrorShown } from "@/lib/loadError";
import { trackEvent } from "@/lib/analytics";

export type SignOutPhase = "pending" | "failed";

/** A sign-out that takes longer counts as failed, so the user is not left guessing. */
const SIGN_OUT_TIMEOUT_MS = 10_000;

// AbortSignal.timeout() is missing in older browsers.
function timeoutSignal(): AbortSignal {
  const controller = new AbortController();
  window.setTimeout(() => controller.abort(), SIGN_OUT_TIMEOUT_MS);
  return controller.signal;
}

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
  /** Leaves this page if another tab signed out or in as somebody else. */
  checkAccount: () => void;
  leaveForNewAccount: () => void;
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

  // A load failed. The page says so where its content is missing; a short message is only for
  // pages that still show older data (or nothing that needed the server).
  useEffect(() => {
    let last = 0;
    let timer = 0;
    let failedAt = 0;
    const report = () => {
      if (loadErrorShown()) return;
      if (document.body.hasAttribute("data-scroll-locked")) {
        // A dialog is open: say it afterwards, unless that takes so long that it may be wrong.
        if (Date.now() - failedAt < 10_000) timer = window.setTimeout(report, 1000);
        return;
      }
      if (Date.now() - last <= 10_000) return;
      last = Date.now();
      const shown = client.cache.readQuery({ query: ME })?.me;
      toast.error(i18n.t(shown ? "common:session.notUpToDate" : "common:session.unavailable"), {
        id: "service-unavailable",
      });
    };
    const off = sessionEvents.on("unavailable", () => {
      failedAt = Date.now();
      window.clearTimeout(timer);
      timer = window.setTimeout(report, 300); // the page renders its own answer first
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [client, i18n]);

  // --- one page load, one account (see lib/accountPage.ts) ---

  // The marker this page has already taken into account; a different one is news.
  const [markerAtStart] = useState(accountMarker);
  const seenMarker = useRef(markerAtStart);
  const confirmAccount = useCallback((id: string) => {
    setAccountMarker(id);
    seenMarker.current = accountMarker();
  }, []);

  const userId = user?.id;
  useEffect(() => {
    // Not if another tab changed it while this one was asking who is signed in: that is newer.
    if (userId && (accountMarker() === seenMarker.current || accountMarker() === userId))
      confirmAccount(userId);
  }, [userId, confirmAccount]);

  const leaveForNewAccount = useCallback(() => {
    setUnconfirmedSignOut(null);
    noteAccountSwitch();
    leavePage("/dashboard");
  }, []);

  const checkAccount = useCallback(() => {
    const shown = client.cache.readQuery({ query: ME })?.me?.id;
    const marker = accountMarker();
    // null: storage is blocked or was cleared, which says nothing about the session
    if (!shown || marker === null || marker === shown || marker === seenMarker.current) return;
    if (marker === "") leavePage("/login");
    else leaveForNewAccount();
  }, [client, leaveForNewAccount]);

  const userName = user?.name;
  useEffect(() => {
    if (userName !== undefined && takeAccountSwitchNote())
      toast.info(t("common:session.switched", { name: userName }), { duration: 10_000 });
  }, [userName, t]);

  const signedIn = useCallback(
    async (u: UserFieldsFragment) => {
      const previous = client.cache.readQuery({ query: ME })?.me;
      confirmAccount(u.id);
      if (previous && previous.id !== u.id) {
        leavePage("/dashboard");
        return;
      }
      setSessionExpired(false);
      client.cache.writeQuery({ query: ME, data: { me: u } });
      if (previous) {
        // same account after expiry: refresh the page data (each query shows its own error)
        await client.reFetchObservableQueries().catch((err: unknown) => {
          console.warn("refresh_after_login_failed", { error: String(err) });
        });
      }
    },
    [client, confirmAccount],
  );

  // --- signing out ---

  // A reload while signing out carries on where it was (see the effect below).
  const [signOutState, setSignOutState] = useState<{ id: string; phase: SignOutPhase } | null>(
    () => {
      const id = unconfirmedSignOut();
      return id ? { id, phase: "pending" } : null;
    },
  );

  const signOutId = signOutState?.id;

  const signedOut = useCallback(() => {
    setUnconfirmedSignOut(null);
    setAccountMarker("");
    leavePage("/login");
  }, []);

  /** Resolves to false when the server did not confirm the sign-out. */
  const endSession = useCallback(
    async (id: string) => {
      try {
        const { data: d } = await logoutMutation({
          context: {
            // Named here as well: after a reload this page does not know its account yet, and
            // it must never sign out somebody else who signed in meanwhile.
            headers: { [USER_HEADER]: id },
            fetchOptions: { signal: timeoutSignal() },
          },
        });
        if (!d?.logout) return false;
      } catch (err: unknown) {
        if (errorReason(err) === "ACCOUNT_CHANGED") {
          leaveForNewAccount();
          return true; // this account is no longer signed in here
        }
        console.warn("logout_failed", { error: String(err) });
        return false;
      }
      signedOut();
      return true;
    },
    [logoutMutation, signedOut, leaveForNewAccount],
  );

  const logout = useCallback(async () => {
    const id = signOutId ?? client.cache.readQuery({ query: ME })?.me?.id;
    if (!id) return;
    trackEvent({ name: "logout" });
    setUnconfirmedSignOut(id);
    setSignOutState({ id, phase: "pending" });
    if (!(await endSession(id))) setSignOutState({ id, phase: "failed" });
  }, [client, endSession, signOutId]);

  const staySignedIn = useCallback(async () => {
    if (!signOutId) return;
    try {
      // After a timeout the server may have signed us out after all.
      const { data: d } = await client.query({
        query: ME,
        fetchPolicy: "no-cache",
        context: {
          headers: { [USER_HEADER]: signOutId },
          queryDeduplication: false,
          fetchOptions: { signal: timeoutSignal() },
        },
      });
      if (!d.me) {
        signedOut();
        return;
      }
    } catch (err: unknown) {
      if (errorReason(err) === "ACCOUNT_CHANGED") {
        leaveForNewAccount();
        return;
      }
      console.warn("session_check_failed", { error: String(err) });
    }
    setUnconfirmedSignOut(null);
    // After a reload during an outage nobody is known here, and a public page would look signed
    // out. A private page says that the server cannot be reached.
    if (client.cache.readQuery({ query: ME })?.me?.id === signOutId) setSignOutState(null);
    else leavePage("/dashboard");
  }, [client, signedOut, leaveForNewAccount, signOutId]);

  const resumed = useRef(false);
  useEffect(() => {
    const id = unconfirmedSignOut();
    if (resumed.current || !id) return;
    resumed.current = true;
    void endSession(id).then((confirmed) => {
      if (!confirmed) setSignOutState({ id, phase: "failed" });
    });
  }, [endSession]);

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
      signOut: signOutState?.phase ?? null,
      staySignedIn,
      checkAccount,
      leaveForNewAccount,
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
      signOutState?.phase,
      staySignedIn,
      checkAccount,
      leaveForNewAccount,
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

/**
 * For pages with private data: leaves them as soon as the account they show is no longer the
 * one signed in on this browser. Public pages are left alone.
 */
export function useAccountGuard() {
  const { checkAccount, leaveForNewAccount } = useAuth();
  useLayoutEffect(() => {
    checkAccount(); // the account may have changed while a public page was open
    const onStorage = (e: StorageEvent) => {
      if (isAccountMarker(e.key)) checkAccount();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") checkAccount();
    };
    // The back/forward cache restores a page exactly as it was left. It goes in hidden and
    // is shown again only if the same account is still signed in.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        checkAccount();
        if (unconfirmedSignOut() || accountMarker() === null) leavePage(currentPath());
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
  }, [checkAccount, leaveForNewAccount]);
}
