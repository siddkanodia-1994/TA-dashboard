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
/** Pixels of the whole Levels chart, its RSI panel and the date axis, and the empty share above and below the prices. */
export const HEIGHT = 380, RSI_PART = 84, AXIS_PART = 28, EDGE = 0.06;
/** Levels near the price, which the scale of the Patterns chart keeps in view. The Levels chart keeps every one it draws. */
export const nearLevels = (zones: { lo: number; hi: number; away: number }[]) => zones.filter(z => Math.abs(z.away) < 12).flatMap(z => [z.lo, z.hi]);
/** Price scale of the Levels chart, zoomed in on the levels: they set it with the latest third of the candles in view, so earlier candles can run off the edge. The averages do not count, because following them squeezed the levels. Scrolled back past the latest candle, it follows every candle in view. */
export function closeScale(bars: { high: number; low: number }[], must: number[], view: { from: number; to: number }) {
  const n = bars.length, from = Math.max(0, Math.floor(view.from)), to = Math.min(n - 1, Math.floor(view.to)), latest = view.to >= n - 1; if (to < from) return null;
  const part = latest ? bars.slice(n - Math.max(5, Math.ceil((n - from) / 3))) : bars.slice(from, to + 1), lo = Math.min(...part.map(b => b.low), ...(latest ? must : [])), hi = Math.max(...part.map(b => b.high), ...(latest ? must : []));
  return { minValue: lo, maxValue: hi };
}
/** Zoom of the price scale in percent. At 100 every support and resistance line fits. */
export const ZOOM = { first: 100, least: 25, most: 500, step: 10 };
export const zoomLimits = (v: number) => (Number.isFinite(v) ? Math.min(ZOOM.most, Math.max(ZOOM.least, Math.round(v))) : ZOOM.first);
/** The price scale at a zoom. `at` is the price that keeps its height on the chart: the latest one, or the middle if that is out of view. */
export function zoomScale(range: { minValue: number; maxValue: number }, at: number, log: boolean, zoom: number) {
  if (zoom === 100) return range;
  const to = (p: number) => (log ? Math.log(p) : p), back = (v: number) => (log ? Math.exp(v) : Math.max(0, v)), lo = to(range.minValue), hi = to(range.maxValue), k = zoom / 100;
  const fixed = at >= range.minValue && at <= range.maxValue ? to(at) : (lo + hi) / 2;
  return { minValue: back(fixed - (fixed - lo) / k), maxValue: back(fixed + (hi - fixed) / k) };
}
