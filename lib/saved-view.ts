import { type LookBack, FRAMES, FULL_HISTORY, readLook, writeLook } from "./look-back";
import { EMAS, type LevelsFrame, RANGES, TALL, tallLimits } from "./levels-chart";

/** How the Levels chart opens. "Save view" keeps it in the browser. */
export type SavedView = {
  tf: LevelsFrame;
  /** Months shown on each timeframe. One that was never picked opens on its usual period. */
  months: Partial<Record<LevelsFrame, number>>;
  look: LookBack;
  /** What the Lines menu has switched off: "own" (the chart's own confirmation and support), "weekly", "monthly" or the days of an EMA. */
  off: string[];
  bands: boolean; single: boolean;
  /** Also draws the supports and resistances beyond the nearest three of each. */
  fourth: boolean;
  /** The log price scale, on every price chart. */
  log: boolean;
  /** Height of the Levels chart on each timeframe, in percent of the one that fills the window. Saved as `fill`, which was one number for all three at first: a `tall` from before that was a percentage of 380 pixels, so it no longer counts. */
  tall: Record<LevelsFrame, number>;
};
export const FIRST_VIEW: SavedView = { tf: "daily", months: {}, look: FULL_HISTORY, off: ["weekly", "monthly"], bands: true, single: true, fourth: false, log: true, tall: { daily: TALL.first, weekly: TALL.first, monthly: TALL.first } };
const LINES = ["own", "weekly", "monthly", ...EMAS.map(([days]) => String(days))];
export const writeView = (v: SavedView) => JSON.stringify({
  tf: v.tf, months: Object.fromEntries(FRAMES.flatMap(tf => (v.months[tf] ? [[tf, v.months[tf]]] : []))), look: writeLook(v.look),
  off: LINES.filter(id => v.off.includes(id)), bands: v.bands, single: v.single, fourth: v.fourth, log: v.log, fill: Object.fromEntries(FRAMES.map(tf => [tf, v.tall[tf]])),
});
/** Reads a saved view. Anything missing or unknown falls back to the first view. */
export function readView(text: string | null | undefined): SavedView {
  let x: Record<string, unknown> | null = null;
  try { x = JSON.parse(text ?? "null"); } catch { /* not a saved view */ }
  if (!x || typeof x !== "object") return FIRST_VIEW;
  const kept = (x.months ?? {}) as Record<string, unknown>, off = x.off;
  const fill = x.fill, height = (tf: LevelsFrame) => { const n = fill && typeof fill === "object" ? (fill as Record<string, unknown>)[tf] : fill; return typeof n === "number" ? tallLimits(n) : TALL.first; };
  return {
    tf: FRAMES.find(tf => tf === x.tf) ?? FIRST_VIEW.tf,
    months: Object.fromEntries(FRAMES.flatMap(tf => (RANGES.some(([, n]) => n === kept[tf]) ? [[tf, kept[tf]]] : []))),
    look: readLook(typeof x.look === "string" ? x.look : null),
    off: Array.isArray(off) ? LINES.filter(id => off.includes(id)) : FIRST_VIEW.off,
    bands: x.bands !== false, single: x.single !== false, fourth: x.fourth === true, log: x.log !== false, tall: { daily: height("daily"), weekly: height("weekly"), monthly: height("monthly") },
  };
}
