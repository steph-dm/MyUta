import type { MachineType } from "@/gql/graphql";
import { todayISO } from "@/lib/dates";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDayUTC(dayISO: string): number | null {
  const m = DAY_RE.exec(dayISO);
  if (!m) return null;
  const [, y, mo, d] = m;
  return Date.UTC(Number(y), Number(mo) - 1, Number(d));
}

/** Whole calendar days from `dayISO` (YYYY-MM-DD) to today in the user's own time zone. */
export function daysSinceDay(dayISO: string, now: Date = new Date()): number | null {
  const start = parseDayUTC(dayISO);
  const today = parseDayUTC(todayISO(now));
  if (start === null || today === null) return null;
  return Math.max(0, Math.round((today - start) / DAY_MS));
}

/** Returns days since the latest take on `machine` when below goal and stale >= thresholdDays. */
export function staleBelowGoalDays(
  goal: { achieved: boolean } | undefined,
  reviews: readonly { machineType: MachineType; date: string }[],
  machine: MachineType,
  now: Date = new Date(),
  thresholdDays = 30,
): number | null {
  if (!goal || goal.achieved) return null;
  let latest: string | null = null;
  for (const r of reviews) {
    if (r.machineType !== machine) continue;
    if (latest === null || r.date > latest) latest = r.date;
  }
  if (!latest) return null;
  const days = daysSinceDay(latest, now);
  return days !== null && days >= thresholdDays ? days : null;
}

/** Optional external dictionary lookup URL for a song title's lyric vocabulary. */
export function lyricVocabUrl(title: string): string | null {
  const trimmed = title.trim();
  if (!trimmed) return null;
  return `https://jisho.org/search/${encodeURIComponent(trimmed)}`;
}
