/** Shared by the avatar component and the score card. */
export const AVATAR_COLORS = [
  { className: "bg-blue-700", hex: "#1d4ed8" },
  { className: "bg-sky-700", hex: "#0369a1" },
  { className: "bg-green-700", hex: "#15803d" },
  { className: "bg-orange-700", hex: "#c2410c" },
  { className: "bg-rose-700", hex: "#be123c" },
  { className: "bg-slate-700", hex: "#334155" },
] as const;

export function initials(name: string, email = ""): string {
  const source = (name || email).trim();
  const words = source.split(/[\s@._-]+/).filter(Boolean);
  // Japanese names often have no spaces: use the first two characters.
  if (words.length === 1) return Array.from(words[0]!).slice(0, 2).join("").toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase();
}

export function avatarColor(name: string) {
  let sum = 0;
  for (const ch of name) sum += ch.codePointAt(0) ?? 0;
  return AVATAR_COLORS[sum % AVATAR_COLORS.length]!;
}
