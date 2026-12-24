import { useEffect } from "react";
import i18n from "@/i18n";
import { toast } from "./toast";

/*
 * Every failed load is told, whatever the reason: by a card where the content is missing (see
 * ErrorState), or by a short message that names it when older content is still on screen.
 */
export interface FailedLoad {
  /** The query with its variables. */
  key: string;
  operation: string;
  /** It was meant to show a change the server has already confirmed. */
  afterChange: boolean;
}

let cards = 0;

/** For the card that replaces content which could not be loaded. */
export function useLoadErrorCard() {
  useEffect(() => {
    cards++;
    return () => {
      cards--;
    };
  }, []);
}

const MESSAGE = "load";
const NAMES: Record<string, () => string> = {
  Reviews: () => i18n.t("common:nav.reviews"),
  Dashboard: () => i18n.t("common:errors.statistics"),
  Song: () => i18n.t("common:nav.songs"),
  Songs: () => i18n.t("common:nav.songs"),
  Artist: () => i18n.t("common:nav.artists"),
  Artists: () => i18n.t("common:nav.artists"),
  Favorites: () => i18n.t("common:errors.favorites"),
};

const failed = new Map<string, string>(); // key -> operation
let afterChange = false;
let timer = 0;
let last = { text: "", at: 0 };
let signedIn = () => false;

/** What the message says at the moment it appears; null when everything has loaded after all. */
function sentence(): string | null {
  if (!failed.size) return null;
  if (!signedIn()) return i18n.t("common:session.unavailable");
  const names = new Set([...failed.values()].flatMap((name) => NAMES[name]?.() ?? []));
  return i18n.t("common:errors.notUpdated", {
    what: names.size
      ? [...names].join(i18n.t("common:errors.listSeparator"))
      : i18n.t("common:errors.someData"),
  });
}

function report() {
  timer = 0;
  const always = afterChange; // the list contradicts what the user has just been told
  afterChange = false;
  const text = sentence();
  if (!text) return;
  // A card already says that the server has a problem, and nobody needs the same sentence twice.
  if (!always && (cards > 0 || (text === last.text && Date.now() - last.at <= 10_000))) return;
  last = { text, at: Date.now() };
  toast.error(sentence, { key: MESSAGE });
}

export function loadFailed(load: FailedLoad) {
  if (!timer && !toast.pending(MESSAGE)) failed.clear(); // what was said before is over
  failed.set(load.key, load.operation);
  afterChange ||= load.afterChange;
  window.clearTimeout(timer);
  timer = window.setTimeout(report, 300); // the page renders its card first
}

export function loadSucceeded(key: string) {
  failed.delete(key);
}

/** Visitors who are not signed in have no lists that could be out of date. */
export function setSignedInCheck(check: () => boolean) {
  signedIn = check;
}
