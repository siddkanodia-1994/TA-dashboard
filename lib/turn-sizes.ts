// The browser loads this file too, so it imports nothing. A test keeps the numbers equal to the swings in lib/engine/zones.ts.
/** Smallest reversal that counts as a turn for the bands, as shares of price. */
export type Turns = { daily: number; weekly: number; monthly: number };
/** The standard sizes, used until the owner saves others. Every past record of the daily and weekly bands was measured with them. */
export const FIXED: Turns = { daily: 0.06, weekly: 0.1, monthly: 0.15 };
/** In percent. Smaller turns would be ordinary noise inside one zone, and larger ones leave almost no zones. */
export const LIMITS = { daily: [2, 20], weekly: [4, 40], monthly: [5, 60] } as const;
/** 0.075 as "7.5". */
export const percent = (x: number) => String(+(x * 100).toFixed(1));
/** Percentages typed by the owner as shares of price, or what is wrong with them. */
export function checkTurns(x: any): Turns | string {
  const out = { ...FIXED };
  for (const tf of ["daily", "weekly", "monthly"] as const) {
    const v = x?.[tf], [lo, hi] = LIMITS[tf];
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) return `The ${tf} number must be between ${lo}% and ${hi}%.`;
    out[tf] = Math.round(v * 10) / 1000;
  }
  return out;
}
