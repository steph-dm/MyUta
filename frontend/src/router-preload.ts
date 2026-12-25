import type { ComponentType } from "react";

type PageModule = { default: ComponentType };

/**
 * A page for React.lazy that is there at once when its code is loaded already. A promise, even
 * a settled one, makes React show the placeholder first, and then keep it for 300 ms.
 */
export function page(load: () => Promise<PageModule>): () => Promise<PageModule> {
  let loaded: PageModule | undefined;
  return () => {
    const mod = loaded;
    if (mod)
      return { then: (ok: (m: PageModule) => void) => ok(mod) } as unknown as Promise<PageModule>;
    return load().then((m) => (loaded = m));
  };
}

/** Lazy page modules, shared by the router and the preloading here. */
export const pages = {
  layout: page(() => import("@/components/layout/AppLayout")),
  landing: page(() => import("@/pages/Landing")),
  demo: page(() => import("@/pages/Demo")),
  login: page(() => import("@/pages/auth/Login")),
  register: page(() => import("@/pages/auth/Register")),
  forgot: page(() => import("@/pages/auth/ForgotPassword")),
  reset: page(() => import("@/pages/auth/ResetPassword")),
  verify: page(() => import("@/pages/auth/VerifyEmail")),
  dashboard: page(() => import("@/pages/Dashboard")),
  reviews: page(() => import("@/pages/Reviews")),
  songs: page(() => import("@/pages/Songs")),
  song: page(() => import("@/pages/SongDetail")),
  artists: page(() => import("@/pages/Artists")),
  artist: page(() => import("@/pages/ArtistDetail")),
  profile: page(() => import("@/pages/Profile")),
  notFound: page(() => import("@/pages/NotFound")),
};

type Load = () => Promise<unknown>;

const publicPages: Record<string, Load> = {
  "/": pages.landing,
  "/demo": pages.demo,
  "/login": pages.login,
  "/register": pages.register,
  "/forgot-password": pages.forgot,
  "/reset-password": pages.reset,
  "/verify-email": pages.verify,
};

const byPath: Record<string, Load> = {
  "/dashboard": pages.dashboard,
  "/reviews": pages.reviews,
  "/songs": pages.songs,
  "/artists": pages.artists,
  "/profile": pages.profile,
};

export function preloadRoute(path: string) {
  void byPath[path]?.();
}

const noop = () => undefined;

function currentPage(path: string): Load[] {
  if (publicPages[path]) return [publicPages[path]];
  if (byPath[path]) return [pages.layout, byPath[path]];
  if (/^\/songs\/[^/]+$/.test(path)) return [pages.layout, pages.song];
  if (/^\/artists\/[^/]+$/.test(path)) return [pages.layout, pages.artist];
  return [pages.notFound];
}

/**
 * Starts loading the code of the page this visit begins with, while the app asks who is signed
 * in. Nothing may wait for it: the app has to work (sign-in, sign-out) while a file is missing.
 */
export function preloadCurrent(path: string) {
  for (const load of currentPage(path.replace(/\/+$/, "") || "/")) load().then(noop, noop); // the router asks again and shows what went wrong
}
