/**
 * One page load serves one account. All tabs share the session cookie, so when the account
 * changes (sign-out, somebody else signs in, in this tab or another one) the page is loaded
 * again instead of being updated: nothing the previous account had in memory can survive.
 *
 * The marker tells other tabs, and pages restored from the back/forward cache, who was last
 * confirmed as signed in on this browser. It is a hint for the display. What stops a page
 * that missed it is the account header (see lib/apollo.ts), which the server checks.
 */
import i18n from "@/i18n";

const MARKER = "myuta-account"; // localStorage: account id, or "" after a confirmed sign-out
const UNCONFIRMED = "myuta-signing-out"; // sessionStorage: account id
const SWITCHED = "myuta-switched"; // sessionStorage: "1"

type Area = "localStorage" | "sessionStorage";

function read(area: Area, key: string): string | null {
  try {
    return window[area].getItem(key);
  } catch {
    return null; // storage unavailable
  }
}

function write(area: Area, key: string, value: string | null) {
  try {
    if (value === null) window[area].removeItem(key);
    else window[area].setItem(key, value);
  } catch {
    // storage unavailable: the server check still protects the data
  }
}

/** The account last confirmed on this browser, "" after a sign-out, null when unknown. */
export const accountMarker = () => read("localStorage", MARKER);
export const setAccountMarker = (id: string) => write("localStorage", MARKER, id);
export const isAccountMarker = (key: string | null) => key === MARKER || key === null;

/** The account whose sign-out the server has not confirmed yet; survives a reload. */
export const unconfirmedSignOut = () => read("sessionStorage", UNCONFIRMED);
export const setUnconfirmedSignOut = (id: string | null) =>
  write("sessionStorage", UNCONFIRMED, id);

/** Leaves a note for the next page load: "this browser is now signed in as …". */
export const noteAccountSwitch = () => write("sessionStorage", SWITCHED, "1");
export function takeAccountSwitchNote(): boolean {
  const noted = read("sessionStorage", SWITCHED) === "1";
  if (noted) write("sessionStorage", SWITCHED, null);
  return noted;
}

let leaving = false;

export function hidePage() {
  // opacity as well: a child with its own visibility (chart tooltips) would stay visible
  document.documentElement.style.visibility = "hidden";
  document.documentElement.style.opacity = "0";
}

export function showPage() {
  if (leaving) return;
  document.documentElement.style.visibility = "";
  document.documentElement.style.opacity = "";
}

/** True once this page is being left for another account or the login page. */
export const pageLeft = () => leaving;

let clearApp = () => {};

/** Tells leavePage how to take the whole app down (set once, in index.tsx). */
export function onLeavePage(clear: () => void) {
  clearApp = clear;
}

/**
 * Replaces this page with a fresh load of `path`. What is on screen is hidden at once. If the
 * new page is not there soon (Stop was pressed, or the server hangs), the old one is removed
 * for good and a link takes its place; when to go on is then up to the user.
 */
export function leavePage(path: string) {
  if (leaving) return;
  leaving = true;
  hidePage();
  window.location.replace(path);
  window.setTimeout(() => showLeftPage(path), 700);
}

function showLeftPage(path: string) {
  try {
    clearApp(); // nothing can render any more, neither content nor a late dialog or message
  } catch (err: unknown) {
    console.error("app_unmount_failed", { error: String(err) });
  }
  const signedOut = path === "/login"; // only used once the server has confirmed it
  const message = document.createElement("p");
  message.setAttribute("role", "status");
  message.className = "text-sm";
  message.textContent = signedOut ? i18n.t("signOut.done") : i18n.t("session.reload");
  const link = document.createElement("a");
  link.href = path;
  link.className =
    "inline-flex min-h-11 items-center rounded-md px-4 text-sm font-medium bg-[var(--k-primary)] text-[var(--k-primary-ink)] hover:bg-[var(--k-primary-hover)]";
  link.textContent = signedOut ? i18n.t("signOut.toLogin") : i18n.t("session.load");
  const page = document.createElement("main");
  page.className =
    "flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-4 text-center text-foreground";
  page.append(message, link);
  document.body.replaceChildren(page);
  document.documentElement.style.visibility = "";
  document.documentElement.style.opacity = "";
  link.focus();
  // Back may return to this page much later, when it is no longer true.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) window.location.reload();
  });
  // The same when somebody signs in again in another tab: /login leads to the open account.
  window.addEventListener("storage", (e) => {
    if (signedOut && isAccountMarker(e.key) && accountMarker()) window.location.replace(path);
  });
}

export const currentPath = () => window.location.pathname + window.location.search;
