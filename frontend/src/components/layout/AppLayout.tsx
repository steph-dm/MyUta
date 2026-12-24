import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  LayoutDashboard,
  ListMusic,
  LogOut,
  Menu,
  Mic2,
  Music,
  Search,
  X,
} from "lucide-react";
import { DASHBOARD } from "@/graphql/reviews";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import UserAvatar from "@/components/ui/user-avatar";
import { ErrorBoundary } from "@/components/shared/chrome";
import ReauthDialog from "@/components/auth/ReauthDialog";
import FloatingPlayer from "@/components/player/FloatingPlayer";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { OpenLayer } from "@/lib/layers";
import { preloadRoute } from "@/router-preload";
import { cn } from "@/lib/utils";
import CommandPalette from "./CommandPalette";

const LogReviewDialog = lazy(() => import("@/components/reviews/LogReviewDialog"));

const NAV = [
  { to: "/dashboard", key: "dashboard", icon: LayoutDashboard },
  { to: "/reviews", key: "reviews", icon: ListMusic },
  { to: "/songs", key: "songs", icon: Music },
  { to: "/artists", key: "artists", icon: Mic2 },
] as const;

function readCollapsed(): boolean {
  try {
    return localStorage.getItem("sidebarCollapsed") === "true";
  } catch {
    return false;
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable || target.closest("[contenteditable='true']") !== null;
}

export default function AppLayout() {
  const { t } = useTranslation(["common", "reviews", "artists"]);
  const { user, logout } = useAuth();
  const { stop: stopPlayer } = usePlayer();
  // The queue outlives this layout: end it on sign-out, or the next account would inherit it.
  useEffect(() => stopPlayer, [stopPlayer]);
  const location = useLocation();
  const isLarge = useMediaQuery("(min-width: 1024px)");
  const isApple =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [quickLogMounted, setQuickLogMounted] = useState(false);
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const isCollapsed = collapsed && isLarge;

  // Uses cache-first so cold deep links still show live nav counts without duplicate fetches.
  const { data: cachedDash } = useQuery(DASHBOARD, { fetchPolicy: "cache-first" });
  const stats = cachedDash?.dashboardStats;

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("sidebarCollapsed", String(collapsed));
    } catch {
      // storage unavailable
    }
  }, [collapsed]);

  const [lastPath, setLastPath] = useState(location.pathname);
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname);
    setDrawerOpen(false);
  }

  const openQuickLog = useCallback(() => {
    setQuickLogMounted(true);
    setQuickLogOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    requestAnimationFrame(() => menuToggleRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!drawerOpen || isLarge) return;
    drawerCloseRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, isLarge, closeDrawer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        if (
          !paletteOpen &&
          (quickLogOpen || document.querySelector('[role="dialog"], [role="alertdialog"]'))
        ) {
          return;
        }
        e.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (
        e.key.toLowerCase() === "n" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.repeat &&
        !paletteOpen &&
        !quickLogOpen &&
        !drawerOpen &&
        !isEditableTarget(e.target) &&
        !document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        e.preventDefault();
        openQuickLog();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, quickLogOpen, drawerOpen, openQuickLog]);

  // On small screens the closed drawer is inert: not focusable, hidden from screen readers.
  const hidden = !isLarge && !drawerOpen;

  const activeSection = location.pathname.startsWith("/reviews")
    ? t("nav.reviews")
    : location.pathname.startsWith("/songs")
      ? t("nav.songs")
      : location.pathname.startsWith("/artists")
        ? t("nav.artists")
        : location.pathname.startsWith("/profile")
          ? t("nav.profile")
          : t("nav.dashboard");

  const topBarCount = !stats
    ? null
    : location.pathname.startsWith("/songs")
      ? t("artists:card.songs", { count: stats.totalSongs })
      : location.pathname.startsWith("/artists")
        ? t("artists:catalog", { count: stats.totalArtists })
        : t("reviews:count", { count: stats.totalReviews });

  const navBadge = (key: (typeof NAV)[number]["key"]): number | null => {
    if (!stats) return null;
    if (key === "reviews") return stats.totalReviews;
    if (key === "songs") return stats.totalSongs;
    if (key === "artists") return stats.totalArtists;
    return null;
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="k-beam fixed inset-x-0 top-0 z-50 pointer-events-none" aria-hidden="true" />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-md focus:border focus:border-border focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:text-foreground"
      >
        {t("nav.skipToContent")}
      </a>

      {/* Mobile top bar */}
      <header className="lg:hidden fixed top-0 inset-x-0 z-30 h-14 bg-rail/95 backdrop-blur border-b border-border flex items-center justify-between px-3.5">
        <Link to="/dashboard" className="flex min-h-11 items-center gap-2.5 min-w-0">
          <img src="/favicon.svg" alt="" className="h-7 w-7 shrink-0 rounded-md" />
          <span className="text-[15px] font-semibold tracking-[-0.02em] truncate">
            {t("appName")}
          </span>
        </Link>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="h-11 w-11 p-0"
            onClick={() => setPaletteOpen(true)}
            aria-label={t("command.open")}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            ref={menuToggleRef}
            variant="ghost"
            size="sm"
            className="h-11 w-11 p-0 text-foreground"
            onClick={() => setDrawerOpen((o) => !o)}
            aria-expanded={drawerOpen}
            aria-controls="app-sidebar"
            aria-label={drawerOpen ? t("actions.closeMenu") : t("actions.openMenu")}
          >
            {drawerOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </header>

      {/* Left Obsidian Navigation Rail */}
      <aside
        id="app-sidebar"
        inert={hidden || undefined}
        aria-hidden={hidden || undefined}
        className={cn(
          "fixed top-0 left-0 h-screen bg-rail border-r border-border z-50 lg:z-30 flex flex-col transition-transform lg:translate-x-0",
          isCollapsed ? "w-16" : "w-[228px]",
          drawerOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div
          className={cn(
            "h-12 px-3.5 border-b border-border flex items-center",
            isCollapsed ? "justify-center" : "justify-between gap-2",
          )}
        >
          <Link to="/dashboard" className="flex min-h-11 items-center gap-2.5 min-w-0">
            <img src="/favicon.svg" alt="" className="h-7 w-7 shrink-0 rounded-md" />
            {!isCollapsed && (
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="text-[15px] font-semibold tracking-[-0.02em] truncate">
                  {t("appName")}
                </span>
                <span className="text-[10px] text-[var(--k-primary-light)]" aria-hidden="true">
                  ◆
                </span>
              </span>
            )}
          </Link>
          {!isLarge && (
            <Button
              ref={drawerCloseRef}
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 w-11 p-0 text-muted-foreground hover:text-foreground"
              onClick={closeDrawer}
              aria-label={t("actions.closeMenu")}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>

        <nav aria-label={t("nav.main")} className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
          {NAV.map(({ to, key, icon: Icon }) => {
            const count = navBadge(key);
            return (
              <NavLink
                key={to}
                to={to}
                onMouseEnter={() => preloadRoute(to)}
                onFocus={() => preloadRoute(to)}
                title={isCollapsed ? t(`nav.${key}`) : undefined}
                className={({ isActive }) =>
                  cn(
                    "group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 touch:min-h-11 text-[13.5px] font-medium border transition-colors",
                    isActive
                      ? "bg-raised text-foreground border-[var(--k-border-strong)] obsidian-specular"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:bg-raised/60",
                    isCollapsed && "justify-center px-0",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && !isCollapsed && (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[var(--k-primary-light)]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive
                          ? "text-[var(--k-primary-light)]"
                          : "text-muted-foreground group-hover:text-foreground",
                      )}
                      aria-hidden="true"
                    />
                    <span className={cn("truncate flex-1", isCollapsed && "sr-only")}>
                      {t(`nav.${key}`)}
                    </span>
                    {!isCollapsed && count !== null && (
                      <span
                        className={cn(
                          "font-mono text-[11px] tabular-nums rounded-full px-1.5 py-0.5 leading-none border",
                          isActive
                            ? "bg-[var(--k-primary-tint)] border-[var(--k-primary-ring)] text-[var(--k-primary-light)]"
                            : "bg-card border-border text-muted-foreground",
                        )}
                      >
                        {count}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Bottom Obsidian Telemetry / User Pod */}
        <div className="border-t border-border p-2.5">
          <div
            className={cn(
              "rounded-lg border border-border bg-card obsidian-specular p-2 space-y-2",
              isCollapsed && "p-1.5 flex flex-col items-center",
            )}
          >
            <NavLink
              to="/profile"
              onMouseEnter={() => preloadRoute("/profile")}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 rounded-md px-1.5 py-1.5 transition-colors hover:bg-raised",
                  isActive && "bg-raised",
                  isCollapsed && "justify-center px-1",
                )
              }
              title={isCollapsed ? t("nav.profile") : undefined}
            >
              <div className="relative shrink-0">
                <UserAvatar name={user?.name ?? ""} email={user?.email} size="sm" />
                <span
                  className={cn(
                    "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card",
                    online ? "bg-[var(--k-known)]" : "bg-[var(--k-learn)]",
                  )}
                  aria-hidden="true"
                />
              </div>
              <div className={cn("min-w-0 flex-1", isCollapsed && "sr-only")}>
                <p className="text-[13px] font-medium text-foreground truncate leading-tight">
                  {user?.name}
                </p>
                {stats ? (
                  <p className="font-mono text-[11px] tabular-nums text-muted-foreground truncate mt-0.5">
                    {t("reviews:count", { count: stats.totalReviews })} ·{" "}
                    {t("artists:card.songs", { count: stats.totalSongs })}
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    {t("nav.profile")}
                  </p>
                )}
              </div>
            </NavLink>
            <div
              className={cn(
                "flex items-center justify-between gap-2 pt-1 border-t border-border/70",
                isCollapsed && "flex-col border-t-0 pt-0",
              )}
            >
              <Button
                variant="outline"
                size="sm"
                onClick={() => void logout()}
                className={cn("h-7 text-xs", !isCollapsed ? "flex-1 px-2" : "w-8 p-0")}
                aria-label={t("actions.logout")}
                title={t("actions.logout")}
              >
                {isCollapsed ? (
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <>
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="truncate">{t("actions.logout")}</span>
                  </>
                )}
              </Button>
              <ThemeToggle />
            </div>
          </div>
        </div>

        {isLarge && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="group absolute -right-[22px] top-12 inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={isCollapsed ? t("actions.expandSidebar") : t("actions.collapseSidebar")}
          >
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--k-border-strong)] bg-card transition-colors group-hover:bg-surface4">
              <ChevronLeft
                className={cn("w-3.5 h-3.5 transition-transform", isCollapsed && "rotate-180")}
                aria-hidden="true"
              />
            </span>
          </button>
        )}
      </aside>

      {drawerOpen && !isLarge && (
        <>
          <OpenLayer />
          <div
            className="fixed inset-0 bg-[var(--k-scrim)] backdrop-blur-[2px] z-40"
            aria-hidden="true"
            onClick={closeDrawer}
          />
        </>
      )}

      {/* Desktop Top Command Bar (kept outside <main> so route landmarks stay clean) */}
      <header
        className={cn(
          "hidden lg:flex sticky top-0 z-20 h-12 items-center justify-between border-b border-border bg-rail/90 backdrop-blur px-6",
          isCollapsed ? "lg:ml-16" : "lg:ml-[228px]",
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] text-[var(--k-primary-light)]" aria-hidden="true">
            ◆
          </span>
          <span className="text-[13px] font-medium text-foreground truncate">{activeSection}</span>
          {topBarCount && (
            <span className="hidden xl:inline-flex items-center gap-1.5 ml-2 rounded-full border border-[var(--k-primary-ring)] bg-[var(--k-primary-tint)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--k-primary-light)]">
              {topBarCount}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="inline-flex h-8 items-center gap-2.5 rounded-md border border-[var(--k-border-control)] bg-control px-2.5 text-xs text-muted-foreground hover:border-[var(--k-border-control-hover)] hover:bg-surface4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("command.open")}</span>
          <span className="obsidian-kbd" aria-hidden="true">
            {isApple ? "⌘K" : "Ctrl K"}
          </span>
        </button>
      </header>

      <main
        id="main"
        className={cn(
          "min-h-screen pt-14 lg:pt-0",
          "pb-[calc(var(--player-height,0px)+6rem+env(safe-area-inset-bottom))] sm:pb-[calc(var(--player-height,0px)+7rem)]",
          isCollapsed ? "lg:ml-16" : "lg:ml-[228px]",
        )}
      >
        <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </div>
      </main>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} onLogTake={openQuickLog} />
      {quickLogMounted && (
        <Suspense fallback={null}>
          <LogReviewDialog open={quickLogOpen} onOpenChange={setQuickLogOpen} />
        </Suspense>
      )}
      <FloatingPlayer />
      <ReauthDialog />
    </div>
  );
}
