import type { Analysis } from "./analyze";
import { type Bar, emaLine, monthly, rsi, weekly } from "./engine/indicators";

export type LevelsFrame = "daily" | "weekly" | "monthly";
/** Averages of daily closes, on every timeframe. Each has its own colour, away from the bands. */
export const EMAS: [number, string][] = [[20, "#d97706"], [50, "#a02fb8"], [100, "#0097a7"], [200, "#1f2328"]];
/** Confirmation and primary support of the weekly and monthly levels, for the daily chart. `off` holds what is switched off. Equal prices share a line. */
export function biggerLines(plans: Analysis["plans"], off: string[], short: boolean) {
  const out: { price: number; label: string; color: string }[] = [];
  for (const [id, name] of [["weekly", "weekly"], ["monthly", "monthly"]] as const) for (const [what, color] of [["confirmation", "#137a43"], ["support", "#b3261e"]] as const) {
    const p = plans[id]; if (!p || off.includes(id)) continue;
    const price = what === "support" ? p.support : p.trigger, word = short && what === "confirmation" ? "confirm" : what, same = out.find(x => x.price === price && x.color === color);
    if (same) same.label = short ? `W, M ${word}` : `weekly and monthly ${word}`; else out.push({ price, color, label: `${short ? name[0].toUpperCase() : name} ${word}` });
  }
  return out;
}
/** Months of prices the chart opens on. The rest of the history is there to scroll back to. */
export const RANGES: [string, number][] = [["6M", 6], ["1Y", 12], ["3Y", 36], ["5Y", 60], ["10Y", 120], ["Max", 1200]];
/** Days are too thin to read over a longer time, and on a phone over half of it. */
export const startRange = (tf: LevelsFrame, phone: boolean) => (tf === "daily" ? (phone ? 6 : 12) : tf === "weekly" ? (phone ? 36 : 60) : 120);
const back = (d: string, months: number) => { const t = new Date(d); t.setUTCMonth(t.getUTCMonth() - months); return t.toISOString().slice(0, 10); };
/** A range is offered only if the history goes further back than the range before it. */
export const offered = (first: string, last: string) => RANGES.filter((_, k) => !k || first < back(last, RANGES[k - 1][1])).map(r => r[1]);
/** Bars in the last `months`. */
export const barsIn = (bars: { time: string }[], last: string, months: number) => { const from = back(last, months), at = bars.findIndex(b => b.time >= from); return at < 0 ? bars.length : bars.length - at; };
/** The chart of the Levels section, built in the browser from the daily prices the page already has, back to the first usable one. */
export function levelsChart(data: Pick<Analysis, "prices" | "older">, tf: LevelsFrame) {
  const all: Bar[] = [...data.older.prices, ...data.prices].map(([d, o, h, l, c]) => ({ d, o, h, l, c, v: 0 })), set = tf === "daily" ? all : tf === "weekly" ? weekly(all) : monthly(all);
  // The last day inside each bar, where the daily averages are read.
  let k = 0; const ends = set.map((_, i) => { while (k + 1 < all.length && (i + 1 === set.length || all[k + 1].d < set[i + 1].d)) k++; return k; });
  const line = (value: (i: number) => number) => set.flatMap((b, i) => (Number.isFinite(value(i)) ? [{ time: b.d, value: value(i) }] : []));
  const closes = all.map(b => b.c), strength = rsi(set.map(b => b.c));
  return {
    bars: set.map(b => ({ time: b.d, open: b.o, high: b.h, low: b.l, close: b.c })), rsi: line(i => strength[i]),
    averages: EMAS.map(([days, color]) => { const e = emaLine(closes, days); return { days, color, points: line(i => e[ends[i]]) }; }).filter(a => a.points.length),
  };
}
/** Pixels of the RSI panel and the date axis under the prices, and the empty share above and below them. */
export const RSI_PART = 98, AXIS_PART = 28, EDGE = 0.06;
/** Prices the scale of the Levels chart must show: the candles in view and the levels near the price. Averages may run off the edge, because following them squeezed the levels. */
export const nearLevels = (zones: { lo: number; hi: number; away: number }[]) => zones.filter(z => Math.abs(z.away) < 12).flatMap(z => [z.lo, z.hi]);
/** A height at which the closest two levels are `gap` pixels apart, within `least` and `most`. Only levels inside the prices shown count. */
export function clearHeight(bars: { high: number; low: number }[], must: number[], lines: number[], log: boolean, [least, most]: [number, number], gap = 30) {
  const at = (p: number) => (log ? Math.log(p) : p), all = [...bars.flatMap(b => [b.low, b.high]), ...must].filter(p => p > 0); if (!all.length) return least;
  const lo = all.reduce((a, b) => Math.min(a, b)), hi = all.reduce((a, b) => Math.max(a, b)), shown = lines.filter(p => p >= lo && p <= hi).sort((a, b) => a - b);
  const closest = shown.slice(1).reduce((m, p, k) => Math.min(m, at(p) - at(shown[k])), Infinity); if (!(closest > 0) || closest === Infinity) return closest === Infinity ? least : most;
  return Math.round(Math.min(most, Math.max(least, (gap * (at(hi) - at(lo))) / closest / (1 - 2 * EDGE) + RSI_PART + AXIS_PART)));
}
