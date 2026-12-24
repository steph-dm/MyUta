import { toast as sonner } from "sonner";
import { layerOpen, onLayers } from "./layers";

/*
 * Short messages, one after the other. Sonner only draws the one on screen (see Toasts); what
 * is said, when and for how long is decided here:
 *  - While a layer is open or the tab is in the background nobody can read a message. It goes
 *    back to the queue and gets its full time afterwards. An old confirmation is not repeated.
 *  - A confirmation makes room early when something else has to be said.
 */
type Tone = "success" | "error" | "info";
/** A function is asked when the message appears; null: no longer true, say nothing. */
type Text = string | (() => string | null);
interface Options {
  duration?: number;
  /** The same key means the same subject: the newer message replaces the older one. */
  key?: string;
}
interface Message {
  key: string;
  tone: Tone;
  text: Text;
  duration: number;
  raisedAt: number;
}

const DURATION_MS = 5_000;
const MAKES_ROOM_MS = 2_000;
const OLD_CONFIRMATION_MS = 10_000;

const waiting: Message[] = [];
let shown: { message: Message; id: string | number; since: number } | null = null;
let timer = 0;

const paused = () => layerOpen() || document.hidden;

function currentText({ tone, raisedAt, text }: Message): string | null {
  if (tone === "success" && Date.now() - raisedAt > OLD_CONFIRMATION_MS) return null;
  return typeof text === "function" ? text() : text;
}

function remove() {
  window.clearTimeout(timer);
  if (shown) sonner.dismiss(shown.id);
  shown = null;
}

function removeIn(ms: number) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    remove();
    update();
  }, ms);
}

function update() {
  if (paused()) {
    if (shown) waiting.unshift(shown.message);
    remove();
    return;
  }
  while (!shown && waiting.length) {
    const message = waiting.shift()!;
    const text = currentText(message);
    if (text === null) continue;
    const { tone, duration } = message;
    shown = { message, since: Date.now(), id: sonner[tone](text, { duration: Infinity }) };
    removeIn(tone === "success" && waiting.length ? MAKES_ROOM_MS : duration);
  }
}

function say(tone: Tone, text: Text, { key, duration = DURATION_MS }: Options = {}) {
  const message = {
    key: key ?? `${tone}:${String(text)}`,
    tone,
    text,
    duration,
    raisedAt: Date.now(),
  };
  const same = waiting.findIndex((m) => m.key === message.key);
  if (same >= 0) waiting[same] = message;
  else if (shown?.message.key === message.key) {
    waiting.unshift(message); // said again, so that it is noticed again
    remove();
  } else waiting.push(message);
  if (shown?.message.tone === "success")
    removeIn(Math.max(0, MAKES_ROOM_MS - (Date.now() - shown.since)));
  update();
}

onLayers(update);
document.addEventListener("visibilitychange", update);

export const toast = {
  success: (text: Text, options?: Options) => say("success", text, options),
  error: (text: Text, options?: Options) => say("error", text, options),
  info: (text: Text, options?: Options) => say("info", text, options),
  /** On screen or still to come. */
  pending: (key: string) =>
    shown?.message.key === key || waiting.some((message) => message.key === key),
  /** Forgets everything (for tests). */
  clear: () => {
    waiting.length = 0;
    remove();
  },
};
