import type { Genre, MachineType } from "@/gql/graphql";
import { avatarColor, initials } from "./avatar";
import { GENRE_HEX } from "./constants";
import { formatDay } from "./dates";
import { downloadBlob, safeFilename } from "./download";
import { BAND_HEX, MACHINES, scoreBand } from "./machines";

const W = 460;
const H = 280;
const FONT =
  'Inter, system-ui, -apple-system, "Hiragino Sans", "Yu Gothic UI", "Noto Sans JP", sans-serif';
const MONO = '"JetBrains Mono", "Cascadia Mono", ui-monospace, Consolas, monospace';

const MACHINE_PILL: Record<MachineType, { bg: string; fg: string; border: string }> = {
  DAM: { bg: "#1c203d", fg: "#9da7ff", border: "rgba(130, 143, 255, 0.45)" },
  JOYSOUND: { bg: "#271c12", fg: "#f0ae76", border: "rgba(229, 153, 92, 0.45)" },
  KSTAGE: { bg: "#11241a", fg: "#4cc38a", border: "rgba(39, 166, 68, 0.45)" },
};

export interface ScoreCardData {
  score: number;
  date: string;
  machineType: MachineType;
  keyChange: number;
  song: { title: string; genres: Genre[]; artist: { name: string } };
}

export interface ScoreCardText {
  genreLabel: (g: Genre) => string;
  shareTitle: string;
  userName?: string;
  userEmail?: string;
  /** Shown bottom-right; defaults to the current host. */
  site?: string;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  // Fallback for browsers without CanvasRenderingContext2D.roundRect
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && ctx.measureText(chars.join("") + "…").width > max) chars.pop();
  return chars.join("") + "…";
}

function badge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg: string,
  fg: string,
  border?: string,
  fontFamily = FONT,
): number {
  ctx.font = `600 11px ${fontFamily}`;
  const w = ctx.measureText(text).width + 18;
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, 20, 10);
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    roundRect(ctx, x + 0.5, y + 0.5, w - 1, 19, 9.5);
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 9, y + 10);
  return w;
}

/** Draws a shareable PNG of one take and shares or downloads it. */
export async function shareScoreCard(review: ScoreCardData, text: ScoreCardText): Promise<void> {
  const canvas = document.createElement("canvas");
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  const machine = MACHINES[review.machineType];
  const color = BAND_HEX[scoreBand(review.score, review.machineType)];

  // Linear · Obsidian stage backdrop
  const bg = ctx.createRadialGradient(W * 0.5, 0, 12, W * 0.5, H * 0.35, W * 0.85);
  bg.addColorStop(0, "#1c1f3a");
  bg.addColorStop(0.5, "#0b0c10");
  bg.addColorStop(1, "#010102");
  ctx.fillStyle = bg;
  roundRect(ctx, 0, 0, W, H, 12);
  ctx.fill();

  // Outer 1px obsidian hairline & 2px top lavender beam
  ctx.strokeStyle = "#23252a";
  ctx.lineWidth = 1;
  roundRect(ctx, 0.5, 0.5, W - 1, H - 1, 12);
  ctx.stroke();

  const beam = ctx.createLinearGradient(W * 0.12, 0, W * 0.88, 0);
  beam.addColorStop(0, "rgba(130,143,255,0)");
  beam.addColorStop(0.5, "rgba(130,143,255,0.65)");
  beam.addColorStop(1, "rgba(130,143,255,0)");
  ctx.fillStyle = beam;
  ctx.fillRect(W * 0.12, 0, W * 0.76, 2);

  ctx.fillStyle = "#828fff";
  ctx.font = `600 12px ${FONT}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText("◆ マイウタ", W - 24, 28);

  const cx = 95;
  const cy = 135;
  ctx.beginPath();
  ctx.arc(cx, cy, 60, 0, Math.PI * 2);
  ctx.fillStyle = "#0f1011";
  ctx.fill();
  ctx.strokeStyle = "#23252a";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(
    cx,
    cy,
    55,
    -Math.PI / 2,
    -Math.PI / 2 + (Math.PI * 2 * Math.min(review.score, 100)) / 100,
  );
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.fillStyle = "#f7f8f8";
  ctx.font = `600 24px ${MONO}`;
  ctx.textAlign = "center";
  ctx.fillText(review.score.toFixed(3), cx, cy);

  const x = 185;
  const maxW = W - x - 24;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#f7f8f8";
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText(fit(ctx, review.song.title, maxW), x, 92);
  ctx.fillStyle = "#8a8f98";
  ctx.font = `13px ${FONT}`;
  ctx.fillText(fit(ctx, review.song.artist.name, maxW), x, 120);

  let bx = x;
  const pill = MACHINE_PILL[review.machineType];
  bx += badge(ctx, machine.label, bx, 146, pill.bg, pill.fg, pill.border, MONO) + 5;
  if (review.keyChange) {
    bx +=
      badge(
        ctx,
        `${review.keyChange > 0 ? "+" : ""}${review.keyChange}`,
        bx,
        146,
        "#18191a",
        "#d0d6e0",
        "#34343a",
        MONO,
      ) + 5;
  }
  for (const g of review.song.genres) {
    const label = text.genreLabel(g);
    ctx.font = `600 11px ${FONT}`;
    if (bx + ctx.measureText(label).width + 18 > W - 20) break;
    bx += badge(ctx, label, bx, 146, GENRE_HEX[g].bg, GENRE_HEX[g].text, "#23252a") + 4;
  }

  const fy = H - 26;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#8a8f98";
  ctx.font = `11px ${MONO}`;
  ctx.fillText(formatDay(review.date), 24, fy);
  if (text.userName || text.userEmail) {
    const rawName = text.userName || (text.userEmail ?? "").split("@")[0]!;
    ctx.font = `11px ${FONT}`;
    const name = fit(ctx, rawName, 160);
    const w = ctx.measureText(name).width + 21;
    const sx = (W - w) / 2;
    ctx.fillStyle = avatarColor(rawName).hex;
    ctx.beginPath();
    ctx.arc(sx + 8, fy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = `bold 7px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(initials(rawName), sx + 8, fy + 1);
    ctx.textAlign = "left";
    ctx.fillStyle = "#d0d6e0";
    ctx.font = `11px ${FONT}`;
    ctx.fillText(name, sx + 21, fy);
  }
  ctx.textAlign = "right";
  ctx.fillStyle = "#7a7fad";
  ctx.font = `600 10px ${MONO}`;
  ctx.fillText(fit(ctx, text.site ?? window.location.host, 120), W - 24, fy);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  const filename = `myuta-${safeFilename(review.song.title, "score-card")}.png`;
  const file = new File([blob], filename, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: text.shareTitle });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      // share failed or unsupported: fall back to download
    }
  }
  downloadBlob(blob, filename);
}
