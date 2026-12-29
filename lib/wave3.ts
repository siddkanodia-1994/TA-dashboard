import { type Bar, weekly } from "./engine/indicators";
import { wave12, DAILY_SWING, DAILY_FINE } from "./engine/elliott";
import { BIG_LEAST, type BigStage } from "./engine/bigpicture";
import { dailyReading, type Fit } from "./engine/nesting";
// The wave 3 list: stocks whose wave 3, up or down, is about to start or has just started, on daily bars.
/** Trading days a stock stays listed after wave 3 starts. */
export const FRESH = 20;
/** Rs crore. The scan covers companies from this size up. */
export const FLOOR = 500;
/** Which count found the stock: the "Bigger picture" its page shows first, or finished 12% or 8% swings. */
export type Method = "big" | "swing12" | "swing8";
export type Setup = {
  method: Method; dir: "up" | "down"; /** Trading days since the first close beyond wave 1, or null while waiting for it. */ days: number | null; since: string | null;
  /** End of wave 1: a close beyond it starts wave 3. */ breakout: number; /** End of wave 2. */ stop: number; targets: [number, number]; /** Share of wave 1 given back, in percent. */ back: number;
  /** Nearest level between the price and the breakout that would hint at the turn before the breakout: the b wave of wave 2, or the last swing of the move before. Bigger picture only. */ early: number | null;
  /** Whether wave 1 splits into a valid five. Only the bigger picture checks this. */ five: boolean | null;
};
export type Reading = { dir: "up" | "down"; stage: BigStage };
/** `cap` is the market cap in Rs crore on the day `on`. Prices move it from there, and splits do not disturb it. */
export type Company = { symbol: string; name: string; cap: number; on: string };
export type Row = { symbol: string; name: string; price: number; bar: string; /** Rs crore. */ mcap: number; daily: Reading | null; weekly: Reading | null; /** How the daily count sits inside the weekly one. */ fit: Fit; /** Past prices were scaled for an apparent demerger, so the count rests on that being right. */ demerged?: boolean; setups: Setup[] };
/** `missing` is set only when served: the last trading day, if its scan did not save a list. */
export type Wave3List = { asOf: string; scanned: number; rows: Row[]; missing?: string | null };

const brief = (b: Reading | null): Reading | null => b && { dir: b.dir, stage: b.stage };

export function setups(B: Bar[], b = dailyReading(B).daily.big): Setup[] {
  const n = B.length, price = B[n - 1]?.c, out: Setup[] = [];
  const add = (s: Omit<Setup, "days" | "since">, started: number | null) => {
    const days = started == null ? null : n - 1 - started, beyond = s.dir === "up" ? price > s.breakout : price < s.breakout;
    // A breakout that has closed back inside wave 1 is no longer a started wave 3, and is not a fresh setup either.
    if (days == null || (days <= FRESH && beyond)) out.push({ ...s, days, since: started == null ? null : B[started].d });
  };
  if (b?.two && b.confirm != null && (b.stage === "wave 3 possible" || b.stage === "wave 3")) {
    const { two, confirm, dir } = b, s = dir === "up" ? 1 : -1, at = B.findIndex((x, i) => i > two.i && (x.c - confirm) * s > 0);
    const early = [b.first, b.hurdle].filter((x): x is number => x != null && (x - price) * s > 0 && (confirm - x) * s > 0).sort((x, y) => (x - y) * s);
    if (at >= 0 || b.stage === "wave 3 possible") add({ method: "big", dir, breakout: confirm, stop: two.p, targets: [b.targets[0], b.targets[1]], back: 100 * b.back, early: early[0] ?? null, five: b.insideOne.kind === "five" }, at < 0 ? null : at);
  }
  for (const [method, swing] of [["swing12", DAILY_SWING], ["swing8", DAILY_FINE]] as const) {
    const w = wave12(B, swing); if (!w) continue;
    const [zero, one, two] = w.q.map(x => x.p), size = one - zero;
    add({ method, dir: w.side, breakout: one, stop: two, targets: [two + size, two + 1.618 * size], back: (100 * (one - two)) / size, early: null, five: null }, w.started);
  }
  return out;
}

/** One stock's reading. `row` is null when no wave 3 setup was found. */
export type Read = { last: string; row: Row | null };
export function read(c: Company, bars: Bar[], adjustments: string[] = [], older: Bar[] = []): Read | null {
  if (bars.length < BIG_LEAST.daily) return null;
  const last = bars[bars.length - 1], { daily, week } = dailyReading(bars, weekly([...older, ...bars])), found = setups(bars, daily.big);
  if (!found.length) return { last: last.d, row: null };
  const then = bars.findLast(b => b.d <= c.on) ?? bars[0];
  return { last: last.d, row: { symbol: c.symbol, name: c.name, price: last.c, bar: last.d, mcap: (c.cap * last.c) / then.c, daily: brief(daily.big), weekly: brief(week), fit: daily.fit, ...(adjustments.some(x => x.includes("demerger")) ? { demerged: true } : {}), setups: found } };
}
/** The list for the day most stocks last traded. A stock with an older or newer last bar is suspended, rarely traded or out of step, so it is left out. */
export function collect(reads: Read[]): Wave3List {
  const days: Record<string, number> = {}; for (const r of reads) days[r.last] = (days[r.last] ?? 0) + 1;
  const asOf = Object.keys(days).sort((a, b) => days[b] - days[a])[0] ?? "", now = reads.filter(r => r.last === asOf);
  return { asOf, scanned: now.length, rows: now.flatMap(r => r.row ?? []).sort((a, b) => a.symbol.localeCompare(b.symbol)) };
}

export type Line = Row & { setup: Setup; /** Percent the price still has to move to reach the breakout level. */ away: number };
export function pickRows(rows: Row[], method: Method, minCap: number, dir: "up" | "down" = "up"): { about: Line[]; started: Line[] } {
  const about: Line[] = [], started: Line[] = [], s = dir === "up" ? 1 : -1;
  for (const r of rows) {
    const setup = r.setups.find(x => x.method === method && x.dir === dir); if (!setup || r.mcap < Math.max(minCap, FLOOR)) continue;
    (setup.days == null ? about : started).push({ ...r, setup, away: 100 * s * (setup.breakout / r.price - 1) });
  }
  about.sort((a, b) => a.away - b.away); started.sort((a, b) => a.setup.days! - b.setup.days! || b.mcap - a.mcap);
  return { about, started };
}
/** As on the stock page, a target more than 60% below the price is not shown. */
export const usable = (target: number, price: number) => target >= price * 0.4;
/** Percent from the price to the average of the two targets, or null when either target is not shown. */
export const targetMove = ({ price, setup: { targets } }: Pick<Line, "price" | "setup">): number | null =>
  targets.every(t => usable(t, price)) ? 100 * ((targets[0] + targets[1]) / 2 / price - 1) : null;
export type SortValue = string | number | null;
/** Sorted copy. Lines without a value stay last either way, and equal lines keep the order they came in. */
export function sortLines<T>(lines: T[], value: (x: T) => SortValue, up: boolean): T[] {
  return lines.map(x => ({ x, v: value(x) })).sort((a, b) => {
    if (a.v == null || b.v == null) return a.v == null ? (b.v == null ? 0 : 1) : -1;
    return (up ? 1 : -1) * (typeof a.v === "string" ? a.v.localeCompare(String(b.v)) : a.v - Number(b.v));
  }).map(o => o.x);
}
