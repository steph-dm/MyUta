import type { Genre, Issue } from "@/gql/graphql";

export const GENRES: readonly Genre[] = [
  "ANIME",
  "CLASSICAL",
  "ELECTRO",
  "FOLK",
  "HIPHOP",
  "JAZZ",
  "POP",
  "ROCK",
];

export const ISSUES: readonly Issue[] = [
  "BRIDGE",
  "CHORUS",
  "EXPRESSIVENESS",
  "INTRO",
  "MELODY",
  "OUTRO",
  "RANGE",
  "REVIEW",
  "RHYTHM",
  "SPEED",
  "VERSE",
];

const ISSUE_COLORS: Record<Issue, string> = {
  BRIDGE:
    "bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/10 dark:text-cyan-300 dark:border-cyan-400/30",
  CHORUS:
    "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-[#5e6ad2]/15 dark:text-[#9da7ff] dark:border-[#828fff]/35",
  EXPRESSIVENESS:
    "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#27a644]/15 dark:text-[#4cc38a] dark:border-[#27a644]/35",
  INTRO:
    "bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#141516] dark:text-[#d0d6e0] dark:border-[#34343a]",
  MELODY:
    "bg-blue-50 text-blue-800 border-blue-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-400/30",
  OUTRO:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-[#e5995c]/15 dark:text-[#f0ae76] dark:border-[#e5995c]/35",
  RANGE:
    "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-400/30",
  REVIEW:
    "bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#18191a] dark:text-[#d0d6e0] dark:border-[#3e3e44]",
  RHYTHM:
    "bg-rose-50 text-rose-800 border-rose-200 dark:bg-[#e55353]/15 dark:text-[#f27474] dark:border-[#e55353]/35",
  SPEED:
    "bg-red-50 text-red-800 border-red-200 dark:bg-[#241215] dark:text-[#f27474] dark:border-[#e55353]/40",
  VERSE:
    "bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-400/30",
};

const GENRE_COLORS: Record<Genre, string> = {
  ANIME:
    "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-[#5e6ad2]/15 dark:text-[#9da7ff] dark:border-[#828fff]/30",
  CLASSICAL:
    "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#27a644]/15 dark:text-[#4cc38a] dark:border-[#27a644]/30",
  ELECTRO:
    "bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-400/30",
  FOLK: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-[#e5995c]/15 dark:text-[#f0ae76] dark:border-[#e5995c]/30",
  HIPHOP:
    "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-400/30",
  JAZZ: "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/30",
  POP: "bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-400/30",
  ROCK: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-[#e55353]/15 dark:text-[#f27474] dark:border-[#e55353]/30",
};

/** Canvas colours for the shared score card (Obsidian palette). */
export const GENRE_HEX: Record<Genre, { bg: string; text: string }> = {
  ANIME: { bg: "#1c203d", text: "#9da7ff" },
  CLASSICAL: { bg: "#11241a", text: "#4cc38a" },
  ELECTRO: { bg: "#10232b", text: "#67e8f9" },
  FOLK: { bg: "#271c12", text: "#f0ae76" },
  HIPHOP: { bg: "#281a12", text: "#fdba74" },
  JAZZ: { bg: "#11212f", text: "#7dd3fc" },
  POP: { bg: "#1f1833", text: "#c4b5fd" },
  ROCK: { bg: "#261418", text: "#f27474" },
};

export const issueColor = (i: Issue) => ISSUE_COLORS[i];
export const genreColor = (g: Genre) => GENRE_COLORS[g];
