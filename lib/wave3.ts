import type { Bar } from "./engine/indicators";
import { wave12, DAILY_SWING, DAILY_FINE } from "./engine/elliott";
import { bigPicture, BIG_WINDOW } from "./engine/bigpicture";
// The wave 3 list: stocks whose upward wave 3 is about to start or has just started, on daily bars.
/** Trading days a stock stays listed after its breakout. */
export const FRESH = 20;
/** Which count found the stock: 12% swings, 8% swings, or the "Bigger picture" of the stock page. */
export type Method = "swing12" | "swing8" | "big";
export type Setup = {
  method: Method; /** Trading days since the first close above wave 1, or null while waiting for it. */ days: number | null; since: string | null;
  /** End of wave 1: a close above it starts wave 3. */ breakout: number; /** End of wave 2. */ stop: number; targets: [number, number]; /** Share of wave 1 given back, in percent. */ back: number;
};
export type Company = { symbol: string; name: string; shares: number | null };
export type Row = { symbol: string; name: string; price: number; bar: string; /** Rs crore, or null if the share count is unknown. */ mcap: number | null; setups: Setup[] };
export type Wave3List = { asOf: string; scanned: number; noCap: number; rows: Row[] };

export function setups(B: Bar[]): Setup[] {
  const n = B.length, price = B[n - 1]?.c, out: Setup[] = [];
  const add = (method: Method, zero: number, one: number, two: { i: number; p: number }, started: number | null) => {
    const days = started == null ? null : n - 1 - started;
    // A breakout that has closed back below wave 1 is no longer a started wave 3, and is not a fresh setup either.
    if (days != null && (days > FRESH || price <= one)) return;
    const size = one - zero;
    out.push({ method, days, since: started == null ? null : B[started].d, breakout: one, stop: two.p, targets: [two.p + size, two.p + 1.618 * size], back: (100 * (one - two.p)) / size });
  };
  for (const [method, swing] of [["swing12", DAILY_SWING], ["swing8", DAILY_FINE]] as const) {
    const w = wave12(B, swing);
    if (w?.side === "up") add(method, w.q[0].p, w.q[1].p, w.q[2], w.started);
  }
  const b = bigPicture(B, DAILY_SWING, BIG_WINDOW.daily);
  if (b?.dir === "up" && b.one && b.two && (b.stage === "wave 3 possible" || b.stage === "wave 3")) {
    const at = B.findIndex((x, i) => i > b.two!.i && x.c > b.one!.p);
    if (at >= 0 || b.stage === "wave 3 possible") add("big", b.origin.p, b.one.p, b.two, at < 0 ? null : at);
  }
  return out;
}

export function scan(items: { company: Company; bars: Bar[] }[]): Wave3List {
  const used = items.filter(x => x.bars.length >= 250), asOf = used.map(x => x.bars[x.bars.length - 1].d).sort().at(-1) ?? "";
  const rows: Row[] = [];
  let noCap = 0;
  for (const { company: c, bars } of used) {
    const last = bars[bars.length - 1], mcap = c.shares == null ? null : (last.c * c.shares) / 1e7;
    if (mcap == null) noCap++;
    if (last.d !== asOf) continue; // suspended, or its prices are late
    const s = setups(bars);
    if (s.length) rows.push({ symbol: c.symbol, name: c.name, price: last.c, bar: last.d, mcap, setups: s });
  }
  return { asOf, scanned: used.length, noCap, rows };
}

export type Line = Row & { setup: Setup; /** All chosen methods that agree on the stage. */ methods: Method[]; /** Percent from price to the breakout level. */ away: number };
/** Rows for one swing size plus the bigger picture. A stock appears once; if its counts disagree, the swing count decides. */
export function pickRows(rows: Row[], swing: "swing12" | "swing8", minCap: number): { about: Line[]; started: Line[]; unknownCap: number } {
  const about: Line[] = [], started: Line[] = []; let unknownCap = 0;
  for (const r of rows) {
    const chosen = r.setups.filter(s => s.method === swing || s.method === "big"); if (!chosen.length) continue;
    if (r.mcap == null) { unknownCap++; continue; }
    if (r.mcap < minCap) continue;
    const setup = chosen.find(s => s.method === swing) ?? chosen[0];
    const line = { ...r, setup, methods: chosen.filter(s => (s.days == null) === (setup.days == null)).map(s => s.method), away: 100 * (setup.breakout / r.price - 1) };
    (setup.days == null ? about : started).push(line);
  }
  about.sort((a, b) => a.away - b.away); started.sort((a, b) => a.setup.days! - b.setup.days! || b.mcap! - a.mcap!);
  return { about, started, unknownCap };
}
