import { Bar } from "./indicators";
export type Mark = { i: number; n: number; kind: "setup" | "countdown"; side: "buy" | "sell" };
export type DeMark = {
  marks: Mark[]; buySetup: number; sellSetup: number;
  /** c8 is the close of count 8, which the 13 must reach. A bar fully beyond tdst cancels the countdown. */
  countdown: { side: "buy" | "sell"; n: number; c8: number; tdst: number } | null;
  tdstSupport: number | null; tdstResistance: number | null;
  events: { name: string; i: number; stop: number | null }[];
};
/** A setup this long restarts a running countdown. */
const LONG_RUN = 22;
/** One run of setup closes. hi and lo are true highs and lows, low is the lowest traded price. */
type Run = { bars: number[]; count: number; hi: number; lo: number; low: number };
type Countdown = { side: "buy" | "sell"; n: number; c8: number; tdst: number; lo: number; run: Run; marks: Mark[] };
/**
 * TD Sequential. A new setup on the same side restarts a running countdown only if it reaches 22 bars, or if its true
 * range is 100-200% of the setup before it (https://help.symbolik.com/hc/en-us/articles/37782822323987).
 * Otherwise the countdown carries on. An opposite setup always replaces it.
 */
export function demark(B: Bar[]): DeMark {
  const n = B.length, C = B.map(b => b.c);
  const TH = (j: number) => Math.max(B[j].h, j ? C[j - 1] : B[j].h);
  const TL = (j: number) => Math.min(B[j].l, j ? C[j - 1] : B[j].l);
  const fresh = (): Run => ({ bars: [], count: 0, hi: -Infinity, lo: Infinity, low: Infinity });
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
      run.hi = Math.max(run.hi, TH(i)); run.lo = Math.min(run.lo, TL(i)); run.low = Math.min(run.low, B[i].l);
      if (run.count <= 9) run.bars.push(i);
      if (run.count < 9) continue;
      if (run.count === 9) {
        run.bars.forEach((j, k) => marks.push({ i: j, n: k + 1, kind: "setup", side }));
        if (side === "buy") res = run.hi; else sup = run.lo;
        events.push(side === "buy" ? { name: "DeMark buy 9", i, stop: run.low } : { name: "DeMark sell 9", i, stop: null });
      }
      const size = run.hi - run.lo, last = before[side];
      const similar: boolean = cd?.run !== run && last != null && size >= last && size <= 2 * last;
      if (cd?.side === side ? similar || run.count === LONG_RUN : run.count === 9)
        cd = { side, n: 0, c8: 0, tdst: (side === "buy" ? res : sup)!, lo: run.low, run, marks: [] };
    }
    if (cd) {
      cd.lo = Math.min(cd.lo, B[i].l);
      const buy: boolean = cd.side === "buy";
      if (buy ? TL(i) > cd.tdst : TH(i) < cd.tdst) cd = null;
      else if (buy ? C[i] <= B[i - 2].l : C[i] >= B[i - 2].h) {
        if (cd.n === 12) {
          if (buy ? B[i].l <= cd.c8 : B[i].h >= cd.c8) {
            // Counts are drawn only for a finished or running countdown. A cancelled one is removed.
            marks.push(...cd.marks, { i, n: 13, kind: "countdown", side: cd.side });
            events.push({ name: buy ? "DeMark buy 13" : "DeMark sell 13", i, stop: buy ? cd.lo : null });
            cd = null;
          }
        } else { cd.n++; if (cd.n === 8) cd.c8 = C[i]; cd.marks.push({ i, n: cd.n, kind: "countdown", side: cd.side }); }
      }
    }
  }
  if (cd) marks.push(...cd.marks);
  for (const side of ["buy", "sell"] as const) if (now[side].count < 9) now[side].bars.forEach((j, k) => marks.push({ i: j, n: k + 1, kind: "setup", side }));
  return { marks, buySetup: now.buy.count, sellSetup: now.sell.count, countdown: cd ? { side: cd.side, n: cd.n, c8: cd.c8, tdst: cd.tdst } : null, tdstSupport: sup, tdstResistance: res, events };
}
