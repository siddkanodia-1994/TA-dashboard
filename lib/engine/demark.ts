import { Bar } from "./indicators";
type Side = "buy" | "sell";
/** `plus` marks a bar that met the countdown rule but not the 13 against 8 rule, so the 13 was put off. */
export type Mark = { i: number; n: number; kind: "setup" | "countdown"; side: Side; plus?: boolean };
export type DeMarkEvent = {
  name: string; i: number; stop: number | null;
  /** For a 9: the bar on which it was perfected (a low at or below the lows of counts 6 and 7, or the mirror for sells), or null so far. */
  perfected?: number | null;
  /** For a 13: the risk level, one true range beyond the most extreme bar of the whole move. */
  risk?: number;
};
export type DeMark = {
  marks: Mark[]; buySetup: number; sellSetup: number;
  /** c8 is the close of count 8, which the 13 must reach. A bar fully beyond tdst cancels the countdown. */
  countdown: { side: "buy" | "sell"; n: number; c8: number; tdst: number } | null;
  tdstSupport: number | null; tdstResistance: number | null;
  events: DeMarkEvent[];
};
/** A setup this long restarts a running countdown. */
const LONG_RUN = 22;
/** One run of setup closes. hi and lo are true highs and lows, low is the lowest traded price, end is the bar with the most extreme price. */
type Run = { bars: number[]; count: number; hi: number; lo: number; low: number; end: number };
type Countdown = { side: Side; n: number; c8: number; tdst: number; lo: number; end: number; run: Run; marks: Mark[] };
/**
 * TD Sequential. A new setup on the same side restarts a running countdown only if it reaches 22 bars, or if its true
 * range is 100-200% of the setup before it (https://help.symbolik.com/hc/en-us/articles/37782822323987).
 * Otherwise the countdown carries on. An opposite setup always replaces it.
 */
export function demark(B: Bar[]): DeMark {
  const n = B.length, C = B.map(b => b.c);
  const TH = (j: number) => Math.max(B[j].h, j ? C[j - 1] : B[j].h);
  const TL = (j: number) => Math.min(B[j].l, j ? C[j - 1] : B[j].l);
  const fresh = (): Run => ({ bars: [], count: 0, hi: -Infinity, lo: Infinity, low: Infinity, end: -1 });
  /** The bar with the more extreme price: the lower low for buys, the higher high for sells. */
  const further = (side: Side, a: number, b: number) => (a < 0 || (side === "buy" ? B[b].l < B[a].l : B[b].h > B[a].h) ? b : a);
  const open: { buy: DeMarkEvent | null; sell: DeMarkEvent | null } = { buy: null, sell: null }, need = { buy: 0, sell: 0 }; // 9s waiting to be perfected
  const now = { buy: fresh(), sell: fresh() }, before: { buy: number | null; sell: number | null } = { buy: null, sell: null };
  let sup: number | null = null, res: number | null = null, cd: Countdown | null = null;
  const marks: Mark[] = [], events: DeMark["events"] = [];
  for (let i = 4; i < n; i++) {
    for (const side of ["buy", "sell"] as const) {
      if (!(side === "buy" ? C[i] < C[i - 4] : C[i] > C[i - 4])) {
        if (now[side].count >= 9) before[side] = now[side].hi - now[side].lo;
        if (now[side].count) now[side] = fresh();
        continue;
      }
      const run = now[side]; run.count++;
      run.hi = Math.max(run.hi, TH(i)); run.lo = Math.min(run.lo, TL(i)); run.low = Math.min(run.low, B[i].l); run.end = further(side, run.end, i);
      if (run.count <= 9) run.bars.push(i);
      if (run.count < 9) continue;
      if (run.count === 9) {
        run.bars.forEach((j, k) => marks.push({ i: j, n: k + 1, kind: "setup", side }));
        if (side === "buy") res = run.hi; else sup = run.lo;
        const nine: DeMarkEvent = { name: side === "buy" ? "DeMark buy 9" : "DeMark sell 9", i, stop: side === "buy" ? run.low : null, perfected: null };
        events.push(nine); open[side] = nine; open[side === "buy" ? "sell" : "buy"] = null; // an opposite 9 ends the wait
        const [six, seven, eight] = [B[i - 3], B[i - 2], B[i - 1]];
        need[side] = side === "buy" ? Math.min(six.l, seven.l) : Math.max(six.h, seven.h);
        if (side === "buy" ? eight.l <= need.buy : eight.h >= need.sell) { nine.perfected = i; open[side] = null; }
      }
      const size = run.hi - run.lo, last = before[side];
      const similar: boolean = cd?.run !== run && last != null && size >= last && size <= 2 * last;
      if (cd?.side === side ? similar || run.count === LONG_RUN : run.count === 9)
        cd = { side, n: 0, c8: 0, tdst: (side === "buy" ? res : sup)!, lo: run.low, end: run.end, run, marks: [] };
    }
    if (open.buy && B[i].l <= need.buy) { open.buy.perfected = i; open.buy = null; }
    if (open.sell && B[i].h >= need.sell) { open.sell.perfected = i; open.sell = null; }
    if (cd) {
      cd.lo = Math.min(cd.lo, B[i].l); cd.end = further(cd.side, cd.end, i);
      const buy: boolean = cd.side === "buy";
      if (buy ? TL(i) > cd.tdst : TH(i) < cd.tdst) cd = null;
      else if (buy ? C[i] <= B[i - 2].l : C[i] >= B[i - 2].h) {
        if (cd.n === 12) {
          if (buy ? B[i].l <= cd.c8 : B[i].h >= cd.c8) {
            // Counts are drawn only for a finished or running countdown. A cancelled one is removed.
            marks.push(...cd.marks, { i, n: 13, kind: "countdown", side: cd.side });
            events.push({ name: buy ? "DeMark buy 13" : "DeMark sell 13", i, stop: buy ? cd.lo : null, risk: buy ? B[cd.end].l - (TH(cd.end) - TL(cd.end)) : B[cd.end].h + (TH(cd.end) - TL(cd.end)) });
            cd = null;
          } else cd.marks.push({ i, n: 13, kind: "countdown", side: cd.side, plus: true });
        } else { cd.n++; if (cd.n === 8) cd.c8 = C[i]; cd.marks.push({ i, n: cd.n, kind: "countdown", side: cd.side }); }
      }
    }
  }
  if (cd) marks.push(...cd.marks);
  for (const side of ["buy", "sell"] as const) if (now[side].count < 9) now[side].bars.forEach((j, k) => marks.push({ i: j, n: k + 1, kind: "setup", side }));
  return { marks, buySetup: now.buy.count, sellSetup: now.sell.count, countdown: cd ? { side: cd.side, n: cd.n, c8: cd.c8, tdst: cd.tdst } : null, tdstSupport: sup, tdstResistance: res, events };
}
/** A reversal should come within this many bars of a 13 (Symbolik). */
export const REACT = 12;
/** The latest completed 13: its age in bars, its risk level, and the first close beyond its risk level. */
export function lastThirteen(d: DeMark, B: Bar[]): { side: Side; i: number; age: number; risk: number; broken: number | null } | null {
  const e = d.events.findLast(x => x.name.endsWith("13")); if (!e) return null;
  const side: Side = e.name.includes("buy") ? "buy" : "sell", k = B.findIndex((b, j) => j > e.i && (side === "buy" ? b.c < e.risk! : b.c > e.risk!));
  return { side, i: e.i, age: B.length - 1 - e.i, risk: e.risk!, broken: k < 0 ? null : k };
}
