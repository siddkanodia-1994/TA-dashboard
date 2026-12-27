import { Bar } from "./indicators";
type Side = "buy" | "sell";
/** `plus` marks a bar that met the countdown rule but not the 13 against 8 rule, so the 13 was put off. */
export type Mark = { i: number; n: number; kind: "setup" | "countdown"; side: Side; plus?: boolean };
export type DeMarkEvent = {
  name: string; i: number; stop: number | null;
  /** For a 9: the bar on which it was perfected (a low at or below the lows of counts 6 and 7, or the mirror for sells), or null so far. */
  perfected?: number | null;
  /** The risk level: one true range beyond the most extreme bar of the setup (9) or of the whole move (13). */
  risk: number;
  /** The setup trend level (TDST) on the other side of the move: the setup's true high for buys, its true low for sells. */
  target: number;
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
  const beyond = (side: Side, j: number) => (side === "buy" ? B[j].l - (TH(j) - TL(j)) : B[j].h + (TH(j) - TL(j)));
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
        const nine: DeMarkEvent = { name: side === "buy" ? "DeMark buy 9" : "DeMark sell 9", i, stop: side === "buy" ? run.low : null, perfected: null, risk: beyond(side, run.end), target: side === "buy" ? run.hi : run.lo };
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
            events.push({ name: buy ? "DeMark buy 13" : "DeMark sell 13", i, stop: buy ? cd.lo : null, risk: beyond(cd.side, cd.end), target: cd.tdst });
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
  const side: Side = e.name.includes("buy") ? "buy" : "sell", k = B.findIndex((b, j) => j > e.i && (side === "buy" ? b.c < e.risk : b.c > e.risk));
  return { side, i: e.i, age: B.length - 1 - e.i, risk: e.risk, broken: k < 0 ? null : k };
}
/** A signal's levels stay in use for this many bars after it, as long as the record in lib/record.json follows them. */
export const PLAN_BARS = { daily: 60, weekly: 26 } as const;
export type DeMarkPlan = {
  side: Side; n: 9 | 13; i: number;
  /** The close to beat: the close four bars earlier (a TD price flip). It moves each bar until `fired`, the bar that did it. */
  trigger: number; fired: number | null;
  /** A close beyond the stop ends the plan, and so does any trade at the target. */
  stop: number; target: number; state: "waiting" | "triggered" | "reached" | "failed";
};
/** Follows one 9 or 13 up to bar `until`. Only the first `done` bars are finished, and an unfinished one cannot trigger. */
export function followPlan(e: DeMarkEvent, B: Bar[], done = B.length, until = B.length - 1): DeMarkPlan {
  const side: Side = e.name.includes("buy") ? "buy" : "sell", up = side === "buy", past = (a: number, b: number) => (up ? a > b : a < b);
  const p: DeMarkPlan = { side, n: e.name.endsWith("13") ? 13 : 9, i: e.i, trigger: NaN, fired: null, stop: e.risk, target: e.target, state: "waiting" };
  if (!past(e.target, B[e.i].c)) return { ...p, trigger: B[e.i - 3].c, state: "reached" };
  for (let j = e.i + 1; j <= until; j++) {
    if (p.fired == null && j < done && past(B[j].c, B[j - 4].c)) { p.fired = j; p.trigger = B[j - 4].c; p.state = "triggered"; }
    if (past(e.risk, B[j].c)) { p.state = "failed"; break; }
    if (!past(e.target, up ? B[j].h : B[j].l)) { p.state = "reached"; break; }
  }
  if (p.fired == null) p.trigger = B[Math.max(Math.min(done, until + 1), e.i + 1) - 4].c;
  return p;
}
/** The levels to draw: those of the latest 9 or 13 still in play. An older signal counts only if no opposite one came after it. */
export function demarkPlan(d: DeMark, B: Bar[], done = B.length, bars: number = PLAN_BARS.daily): DeMarkPlan | null {
  let side: Side | null = null;
  for (const e of d.events.toReversed()) {
    if (e.i < B.length - 1 - bars) return null;
    const p = followPlan(e, B, done);
    if (side && p.side !== side) return null;
    side = p.side;
    if (p.state === "triggered" || (p.state === "waiting" && (side === "buy" ? p.trigger < p.target : p.trigger > p.target))) return p;
  }
  return null;
}
