import type { MachineType } from "@/gql/graphql";

/**
 * Everything the UI needs to know about a scoring machine. Adding a machine to
 * the schema makes TypeScript require an entry here (see docs/adding-a-machine.md).
 * Class names are complete strings so Tailwind can find them.
 */
export interface MachineMeta {
  label: string;
  short: string;
  kind: "venue" | "home";
  /** Badge colours. */
  badge: string;
  /** Selected button colours. */
  button: string;
  /** Section border. */
  border: string;
  /** Icon/text accent. */
  accent: string;
  /** Chart and score-card colour. */
  hex: string;
  /** Score thresholds for "great / good / ok"; below the last one is "low". */
  bands: readonly [number, number, number];
}

export const MACHINES: Record<MachineType, MachineMeta> = {
  DAM: {
    label: "DAM",
    short: "DAM",
    kind: "venue",
    badge:
      "bg-[#eef0fd] text-[#434eb3] border-[#c5cbf8] dark:bg-[#5e6ad2]/15 dark:text-[#9da7ff] dark:border-[#828fff]/35",
    button:
      "bg-[#4f5bc2] text-white border-[#4f5bc2] hover:bg-[#434eb3] dark:bg-[#5e6ad2] dark:border-[#5e6ad2] dark:text-white dark:hover:bg-[#535fc7]",
    border: "border-[#cfd4f7] dark:border-[#5e6ad2]/30",
    accent: "text-[#434eb3] dark:text-[#828fff]",
    hex: "#6e7bf2",
    bands: [90, 80, 70],
  },
  JOYSOUND: {
    label: "JOYSOUND",
    short: "JOY",
    kind: "venue",
    badge:
      "bg-[#fef4ea] text-[#9a4e13] border-[#f4cca3] dark:bg-[#e5995c]/15 dark:text-[#f0ae76] dark:border-[#e5995c]/35",
    button:
      "bg-[#9a4e13] text-white border-[#9a4e13] hover:bg-[#82400f] dark:bg-[#a85517] dark:border-[#a85517] dark:text-white dark:hover:bg-[#914812]",
    border: "border-[#f4cca3] dark:border-[#e5995c]/30",
    accent: "text-[#9a4e13] dark:text-[#e5995c]",
    hex: "#e5995c",
    bands: [90, 80, 70],
  },
  KSTAGE: {
    label: "K-STAGE",
    short: "K-ST",
    kind: "home",
    badge:
      "bg-[#ecfdf3] text-[#166534] border-[#a7e8c3] dark:bg-[#27a644]/15 dark:text-[#4cc38a] dark:border-[#27a644]/35",
    button:
      "bg-[#166534] text-white border-[#166534] hover:bg-[#14532d] dark:bg-[#1e8036] dark:border-[#1e8036] dark:text-white dark:hover:bg-[#196d2e]",
    border: "border-[#b5ebc9] dark:border-[#27a644]/30",
    accent: "text-[#166534] dark:text-[#4cc38a]",
    hex: "#27a644",
    // K-STAGE accuracy percentages run lower than venue machine scores.
    bands: [85, 70, 55],
  },
};

export const MACHINE_TYPES = Object.keys(MACHINES) as MachineType[];

export type ScoreBand = "great" | "good" | "ok" | "low";

export function scoreBand(score: number, machine: MachineType): ScoreBand {
  const [great, good, ok] = MACHINES[machine].bands;
  if (score >= great) return "great";
  if (score >= good) return "good";
  if (score >= ok) return "ok";
  return "low";
}

export const BAND_HEX: Record<ScoreBand, string> = {
  great: "#27a644",
  good: "#828fff",
  ok: "#e5995c",
  low: "#e55353",
};

export const BAND_BADGE: Record<ScoreBand, string> = {
  great:
    "bg-[#ecfdf3] text-[#166534] border-[#a7e8c3] dark:bg-[#27a644]/15 dark:text-[#4cc38a] dark:border-[#27a644]/35",
  good: "bg-[#eef0fd] text-[#434eb3] border-[#c5cbf8] dark:bg-[#5e6ad2]/15 dark:text-[#9da7ff] dark:border-[#828fff]/35",
  ok: "bg-[#fef4ea] text-[#9a4e13] border-[#f4cca3] dark:bg-[#e5995c]/15 dark:text-[#f0ae76] dark:border-[#e5995c]/35",
  low: "bg-[#fef2f2] text-[#b91c1c] border-[#fecaca] dark:bg-[#241215] dark:text-[#f27474] dark:border-[#e55353]/40",
};

/** Groups items by machine in registry order, largest group first, empty groups last. */
export function groupByMachine<T extends { machineType: MachineType }>(items: readonly T[]) {
  return MACHINE_TYPES.map((type) => ({
    type,
    meta: MACHINES[type],
    items: items.filter((i) => i.machineType === type),
  })).sort((a, b) => b.items.length - a.items.length);
}
