/**
 * One page load serves one account. All tabs share the session cookie, so when the account
 * changes (sign-out, somebody else signs in, in this tab or another one) the page is loaded
 * again instead of being updated: nothing the previous account had in memory can survive.
 *
 * The marker tells other tabs, and pages restored from the back/forward cache, who was last
 * confirmed as signed in on this browser. It is a hint for the display. What stops a page
 * that missed it is the account header (see lib/apollo.ts), which the server checks.
 */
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

/**
 * Replaces this page with a fresh load of `path`. What is on screen is hidden at once and stays
 * hidden, so a cancelled navigation (Stop, Esc) is repeated instead of leaving a blank page.
 */
export function leavePage(path: string) {
  if (leaving) return;
  leaving = true;
  hidePage();
  window.location.replace(path);
  window.setInterval(() => window.location.replace(path), 60_000);
}

export const currentPath = () => window.location.pathname + window.location.search;
