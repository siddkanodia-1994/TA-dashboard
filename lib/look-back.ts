// The browser loads this file too, so it imports nothing.
/** Years of prices whose turns form the bands, for each timeframe. 0 is the full history. */
export type LookBack = { daily: number; weekly: number; monthly: number };
/** The owner's default, and what the past record was measured with. */
export const FULL_HISTORY: LookBack = { daily: 0, weekly: 0, monthly: 0 };
export const LOOKS = [1, 2, 3, 5, 10, 0] as const;
export const FRAMES = ["daily", "weekly", "monthly"] as const;
const BARS: LookBack = { daily: 250, weekly: 52, monthly: 12 };
export const lookName = (years: number) => (years ? `${years} year${years > 1 ? "s" : ""}` : "Full history");
/** "in the full price history" or "in the last 5 years". */
export const lookText = (years: number) => (years ? `in the last ${years > 1 ? `${years} years` : "year"}` : "in the full price history");
/** Bars looked back. */
export const lookBars = (tf: keyof LookBack, years: number) => (years ? years * BARS[tf] : Infinity);
/** Reads "2,5,0" (daily, weekly, monthly). Anything that is not on the list becomes the full history. */
export function readLook(text: string | null | undefined): LookBack {
  const v = (text ?? "").split(",").map(x => (LOOKS as readonly number[]).find(y => String(y) === x) ?? 0);
  return { daily: v[0] ?? 0, weekly: v[1] ?? 0, monthly: v[2] ?? 0 };
}
export const writeLook = (l: LookBack) => FRAMES.map(tf => l[tf]).join();
