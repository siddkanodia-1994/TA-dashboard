import type { Bar } from "./engine/indicators";
import { wave12, DAILY_SWING, DAILY_FINE } from "./engine/elliott";
import { BIG_LEAST, type BigStage } from "./engine/bigpicture";
import { dailyReading, type Fit } from "./engine/nesting";
// The wave 3 list: stocks whose upward wave 3 is about to start or has just started, on daily bars.
/** Trading days a stock stays listed after its breakout. */
export const FRESH = 20;
/** Which count found the stock: the "Bigger picture" its page shows first, or finished 12% or 8% swings. */
export type Method = "big" | "swing12" | "swing8";
export type Setup = {
  method: Method; /** Trading days since the first close above wave 1, or null while waiting for it. */ days: number | null; since: string | null;
  /** End of wave 1: a close above it starts wave 3. */ breakout: number; /** End of wave 2. */ stop: number; targets: [number, number]; /** Share of wave 1 given back, in percent. */ back: number;
  /** Nearest level above the price that would hint at the turn before the breakout: the b wave of wave 2, or the last swing high of the fall before. Bigger picture only. */ early: number | null;
  /** Whether wave 1 splits into a valid five. Only the bigger picture checks this. */ five: boolean | null;
};
export type Reading = { dir: "up" | "down"; stage: BigStage };
export type Company = { symbol: string; name: string; shares: number | null };
export type Row = { symbol: string; name: string; price: number; bar: string; /** Rs crore, or null if the share count is unknown. */ mcap: number | null; daily: Reading | null; weekly: Reading | null; /** How the daily count sits inside the weekly one. */ fit: Fit; /** Past prices were scaled for an apparent demerger, so the count rests on that being right. */ demerged?: boolean; setups: Setup[] };
export type Wave3List = { asOf: string; scanned: number; rows: Row[] };

const brief = (b: Reading | null): Reading | null => b && { dir: b.dir, stage: b.stage };

export function setups(B: Bar[], b = dailyReading(B).daily.big): Setup[] {
  const n = B.length, price = B[n - 1]?.c, out: Setup[] = [];
  const add = (s: Omit<Setup, "days" | "since">, started: number | null) => {
    const days = started == null ? null : n - 1 - started;
    // A breakout that has closed back below wave 1 is no longer a started wave 3, and is not a fresh setup either.
    if (days == null || (days <= FRESH && price > s.breakout)) out.push({ ...s, days, since: started == null ? null : B[started].d });
  };
  if (b?.dir === "up" && b.two && b.confirm != null && (b.stage === "wave 3 possible" || b.stage === "wave 3")) {
    const { two, confirm } = b, at = B.findIndex((x, i) => i > two.i && x.c > confirm), early = [b.first, b.hurdle].filter((x): x is number => x != null && x > price && x < confirm);
    if (at >= 0 || b.stage === "wave 3 possible") add({ method: "big", breakout: confirm, stop: two.p, targets: [b.targets[0], b.targets[1]], back: 100 * b.back, early: early.length ? Math.min(...early) : null, five: b.insideOne.kind === "five" }, at < 0 ? null : at);
  }
  for (const [method, swing] of [["swing12", DAILY_SWING], ["swing8", DAILY_FINE]] as const) {
    const w = wave12(B, swing); if (w?.side !== "up") continue;
    const [zero, one, two] = w.q.map(x => x.p), size = one - zero;
    add({ method, breakout: one, stop: two, targets: [two + size, two + 1.618 * size], back: (100 * (one - two)) / size, early: null, five: null }, w.started);
  }
  return out;
}

export function scan(items: { company: Company; bars: Bar[]; adjustments?: string[] }[]): Wave3List {
  const used = items.filter(x => x.bars.length >= BIG_LEAST.daily), asOf = used.map(x => x.bars[x.bars.length - 1].d).sort().at(-1) ?? "";
  const rows: Row[] = [];
  for (const { company: c, bars, adjustments } of used) {
    const last = bars[bars.length - 1]; if (last.d !== asOf) continue; // suspended, or its prices are late
    const { daily, week } = dailyReading(bars), found = setups(bars, daily.big);
    if (found.length) rows.push({ symbol: c.symbol, name: c.name, price: last.c, bar: last.d, mcap: c.shares == null ? null : (last.c * c.shares) / 1e7, daily: brief(daily.big), weekly: brief(week), fit: daily.fit, ...(adjustments?.some(x => x.includes("demerger")) ? { demerged: true } : {}), setups: found });
  }
  return { asOf, scanned: used.length, rows };
}

export type Line = Row & { setup: Setup; /** Percent from price to the breakout level. */ away: number };
export function pickRows(rows: Row[], method: Method, minCap: number): { about: Line[]; started: Line[]; unknownCap: number } {
  const about: Line[] = [], started: Line[] = []; let unknownCap = 0;
  for (const r of rows) {
    const setup = r.setups.find(s => s.method === method); if (!setup) continue;
    if (r.mcap == null) { unknownCap++; continue; }
    if (r.mcap >= minCap) (setup.days == null ? about : started).push({ ...r, setup, away: 100 * (setup.breakout / r.price - 1) });
  }
  about.sort((a, b) => a.away - b.away); started.sort((a, b) => a.setup.days! - b.setup.days! || b.mcap! - a.mcap!);
  return { about, started, unknownCap };
}
