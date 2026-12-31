import type { Analysis } from "./analyze";
import { type Bar, emaLine, monthly, rsi, weekly } from "./engine/indicators";

export type LevelsFrame = "daily" | "weekly" | "monthly";
/** Averages of daily closes, on every timeframe. Each has its own colour, away from the bands. */
export const EMAS: [number, string][] = [[20, "#d97706"], [50, "#a02fb8"], [100, "#0097a7"], [200, "#1f2328"]];
/** Confirmation and primary support for the Levels chart: solid for its own timeframe, the levels the line under it names, and dashed for the weekly and monthly ones on the daily chart. `off` holds what is switched off, "own" for the chart's own. Equal prices share a line. */
export function planLines(plans: Analysis["plans"], tf: LevelsFrame, price: number, off: string[], short: boolean) {
  const found: { price: number; what: "confirmation" | "support"; from: LevelsFrame[] }[] = [];
  for (const id of tf === "daily" ? (["daily", "weekly", "monthly"] as const) : [tf]) for (const what of ["confirmation", "support"] as const) {
    const p = plans[id]; if (!p || off.includes(id === tf ? "own" : id)) continue;
    const at = what === "support" ? p.support : p.trigger, same = found.find(x => x.price === at && x.what === what);
    if (same) same.from.push(id); else found.push({ price: at, what, from: [id] });
  }
  return found.map(({ price: at, what, from }) => ({
    price: at, solid: from.includes(tf), color: what === "support" ? "#b3261e" : "#137a43",
    // A price past the level counts only once the day, week or month has closed.
    label: (short ? `${from.map(id => id[0].toUpperCase()).join(", ")} ${what === "support" ? what : "confirm"}` : `${from.join(", ").replace(/, (?=[a-z]+$)/, " and ")} ${what}`) + ((what === "support" ? price < at : price > at) ? " (awaiting close)" : ""),
  }));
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
/** Least pixels of the Levels chart at 100%, its RSI panel and the date axis, and the empty share above and below the prices. */
export const HEIGHT = 380, RSI_PART = 84, AXIS_PART = 28, EDGE = 0.06;
/** Levels near the price, which the scale of the Patterns chart keeps in view. The Levels chart keeps every one it draws. */
export const nearLevels = (zones: { lo: number; hi: number; away: number }[]) => zones.filter(z => Math.abs(z.away) < 12).flatMap(z => [z.lo, z.hi]);
/** Price scale of the Levels chart, zoomed in on the levels: they set it with the latest third of the candles in view, so earlier candles can run off the edge. The averages do not count, because following them squeezed the levels. Scrolled back past the latest candle, it follows every candle in view. */
export function closeScale(bars: { high: number; low: number }[], must: number[], view: { from: number; to: number }) {
  const n = bars.length, from = Math.max(0, Math.floor(view.from)), to = Math.min(n - 1, Math.floor(view.to)), latest = view.to >= n - 1; if (to < from) return null;
  const part = latest ? bars.slice(n - Math.max(5, Math.ceil((n - from) / 3))) : bars.slice(from, to + 1), lo = Math.min(...part.map(b => b.low), ...(latest ? must : [])), hi = Math.max(...part.map(b => b.high), ...(latest ? must : []));
  return { minValue: lo, maxValue: hi };
}
/** The chart fills the window from where it starts, less a line for the names of the averages. On a phone and in a low window it keeps `HEIGHT`. */
export const fillHeight = (windowHeight: number, top: number) => Math.min(900, Math.max(HEIGHT, Math.round(windowHeight - top - 40)));
/** The height as each person sets it, in percent of the one that fills the window. */
export const TALL = { first: 100, least: 50, most: 200, step: 10 };
export const tallLimits = (v: number) => (Number.isFinite(v) ? Math.min(TALL.most, Math.max(TALL.least, Math.round(v))) : TALL.first);
/** Pixels at a percentage. The RSI panel and the axis keep their size, so all of the change goes to the prices. */
export const tallPixels = (percent: number, fill: number) => Math.max(240, Math.round((fill * percent) / 100));
/** Most room added below the chart, as a share of its height, for candles that fall off the bottom. */
export const BELOW = 0.25;
type Scale = { minValue: number; maxValue: number };
/** Rupees (or log rupees) per pixel of the price panel, whose own height is `pane` before any room is added below it. */
const perPixel = (r: Scale, pane: number, log: boolean) => (log ? Math.log(r.maxValue / r.minValue) : r.maxValue - r.minValue) / (pane * (1 - 2 * EDGE));
/** Pixels to add below the chart until `low` fits, without moving any level. None if it already fits. */
export function roomBelow(r: Scale, low: number, pane: number, log: boolean) {
  const drop = log ? Math.log(r.minValue / low) : r.minValue - low, u = perPixel(r, pane, log);
  return drop > 0 && u > 0 ? Math.ceil(drop / u / (1 - EDGE)) : 0;
}
/** The price scale once `extra` pixels are added below: every price keeps its distance from the top of the chart. */
export function scaleBelow(r: Scale, pane: number, extra: number, log: boolean): Scale {
  if (!extra) return r;
  const u = perPixel(r, pane, log), to = (p: number) => (log ? Math.log(p) : p), back = (v: number) => (log ? Math.exp(v) : v), top = to(r.maxValue) - u * EDGE * extra;
  return { minValue: back(top - u * (pane + extra) * (1 - 2 * EDGE)), maxValue: back(top) };
}
/** Supports, and resistances, the charts draw at first. Any further from the price are hidden until "4th lines" is ticked, because they crowded the chart. */
export const EACH_SIDE = 3;
/** The lines to draw. `list` runs from the highest to the lowest, so the resistances nearest the price come last and the supports nearest it first. */
export function drawnZones<Z extends { role: string }>(list: Z[], fourth: boolean): Z[] {
  if (fourth) return list;
  const above = list.filter(z => z.role === "resistance").slice(-EACH_SIDE), below = list.filter(z => z.role === "support").slice(0, EACH_SIDE);
  return list.filter(z => (z.role === "resistance" ? above : z.role === "support" ? below : list).includes(z));
}
