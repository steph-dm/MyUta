/** Shared by the avatar component and the score card (WCAG AA with #ffffff). */
export const AVATAR_COLORS = [
  { className: "bg-[#5e6ad2]", hex: "#5e6ad2" },
  { className: "bg-[#3f51b5]", hex: "#3f51b5" },
  { className: "bg-[#1e8036]", hex: "#1e8036" },
  { className: "bg-[#a85517]", hex: "#a85517" },
  { className: "bg-[#7a4ca3]", hex: "#7a4ca3" },
  { className: "bg-[#3c4352]", hex: "#3c4352" },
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
