import { Bar, sma } from "./indicators";
import { pivots, Pivot } from "./elliott";
import { patternSignals, triangleShape, flagShape, cupShape } from "./patterns";
// Chart patterns with their outline, breakout line, stop and measured-move targets.
// Ascending triangle, cup and flag use the rules in patterns.ts (the cup must also have its handle after the right rim); the other eight are built from zigzag pivots.
type At = { i: number; p: number };
export type Shape = {
  name: string; side: "up" | "down"; start: number;
  points: (At & { label: string })[]; outline: At[][];
  /** Breakout line: price at bar i. Flat for most patterns, sloped for wedges and necklines. */
  line: { i: number; p: number; slope: number };
  height: number; stop: number; fit: number; facts: string[];
};
export type Event = Shape & { at: number; level: number; targets: [number, number] };
export type Found = Event & { stage: "forming" | "confirmed"; hit1: boolean };
export type Scale = { thr: number[]; k: number };
export const DAILY: Scale = { thr: [0.04, 0.07], k: 1 };
export const WEEKLY: Scale = { thr: [0.08, 0.12], k: 1.6 };
export const WAIT = 40; // bars a finished shape may wait for its breakout
const GAP = 20, RECENT = 60, TREND = 60;

const lineAt = (s: Shape, i: number) => s.line.p + s.line.slope * (i - s.line.i);
const targetsOf = (s: Shape, level: number): [number, number] => {
  const d = s.side === "up" ? 1 : -1;
  return [Math.max(level + d * 0.62 * s.height, 0.05), Math.max(level + d * s.height, 0.05)];
};
const between = (x: number, a: number, b: number) => x >= a && x <= b;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const pc = (x: number) => `${(Math.abs(x) * 100).toFixed(1)}%`;

/** Price came into the pattern from at least the breakout level, so there is a trend to reverse. */
function cameFrom(B: Bar[], first: number, level: number, up: boolean) {
  const w = B.slice(Math.max(0, first - TREND), first);
  return w.length > 0 && (up ? Math.max(...w.map(b => b.h)) >= level : Math.min(...w.map(b => b.l)) <= level);
}
function double(B: Bar[], q: Pivot[], k: number): Shape | null {
  const [a, m, b] = q, up = a.t === "L", s = up ? 1 : -1;
  const base = up ? Math.min(a.p, b.p) : Math.max(a.p, b.p), height = (m.p - base) * s, gap = Math.abs(a.p / b.p - 1);
  const span = b.i - a.i, mid = (m.i - a.i) / span;
  if (gap > 0.03 * k || !between(height / base, 0.08 * k, 0.35 * k) || !between(span, 12, 130) || !between(mid, 0.2, 0.8)) return null;
  if (!cameFrom(B, a.i, m.p, up)) return null;
  const w = up ? "Bottom" : "Top";
  return {
    name: up ? "Double bottom" : "Double top", side: up ? "up" : "down", start: a.i, height, stop: base,
    points: [{ i: a.i, p: a.p, label: `${w} 1` }, { i: m.i, p: m.p, label: up ? "Middle peak" : "Middle low" }, { i: b.i, p: b.p, label: `${w} 2` }],
    outline: [[a, m, b]], line: { i: m.i, p: m.p, slope: 0 }, fit: clamp(1 - (gap / (0.03 * k) + Math.abs(mid - 0.5) / 0.3) / 2),
    facts: [`the two ${up ? "lows" : "highs"} are ${pc(gap)} apart in price and ${span} bars apart in time`, `the swing between them is ${pc(height / base)}`],
  };
}
function headShoulders(B: Bar[], q: Pivot[], k: number): Shape | null {
  const [ls, n1, hd, n2, rs] = q, up = ls.t === "L", s = up ? 1 : -1;
  const slope = (n2.p - n1.p) / (n2.i - n1.i), neck = (i: number) => n1.p + slope * (i - n1.i);
  const height = (neck(hd.i) - hd.p) * s, dl = (neck(ls.i) - ls.p) * s / height, dr = (neck(rs.i) - rs.p) * s / height;
  const uneven = Math.abs(ls.p / rs.p - 1), time = (hd.i - ls.i) / (rs.i - hd.i), span = rs.i - ls.i;
  if (!between(height / hd.p, 0.08 * k, 0.4 * k) || !between(dl, 0.2, 0.75) || !between(dr, 0.2, 0.75)) return null;
  if (uneven > 0.06 * k || Math.abs(n2.p / n1.p - 1) > 0.06 * k || !between(time, 0.4, 2.5) || !between(span, 25, 150)) return null;
  if (!cameFrom(B, ls.i, neck(ls.i), up)) return null;
  return {
    name: up ? "Inverse head and shoulders" : "Head and shoulders", side: up ? "up" : "down", start: ls.i, height, stop: rs.p,
    points: [{ i: ls.i, p: ls.p, label: "Left shoulder" }, { i: hd.i, p: hd.p, label: "Head" }, { i: rs.i, p: rs.p, label: "Right shoulder" }],
    outline: [[ls, n1, hd, n2, rs]], line: { i: n1.i, p: n1.p, slope }, fit: clamp(1 - (uneven / (0.06 * k) + Math.abs(Math.log(time)) / Math.log(2.5)) / 2),
    facts: [`the head is ${pc(height / hd.p)} ${up ? "below" : "above"} the neckline`, `the shoulders are ${pc(uneven)} apart in price`],
  };
}
/** Five alternating touches between two straight lines: triangle, wedge or rectangle. */
function channel(B: Bar[], q: Pivot[], k: number): Shape | null {
  const hs = q.filter(x => x.t === "H"), ls = q.filter(x => x.t === "L"), start = q[0].i, end = q[4].i, span = end - start;
  if (!between(span, 20, 130)) return null;
  const fitLine = (a: Pivot[]) => { const z = a[a.length - 1], m = (z.p - a[0].p) / (z.i - a[0].i); return { m, at: (i: number) => a[0].p + m * (i - a[0].i) }; };
  const U = fitLine(hs), D = fitLine(ls), three = hs.length === 3 ? hs : ls, off = Math.abs((hs.length === 3 ? U : D).at(three[1].i) / three[1].p - 1);
  if (off > 0.02 * k) return null;
  let out = 0;
  for (let i = start; i <= end; i++) if (B[i].c > U.at(i) * 1.01 || B[i].c < D.at(i) * 0.99) out++;
  if (out > span * 0.05) return null;
  const ws = U.at(start) - D.at(start), we = U.at(end) - D.at(end), mid = (U.at(start) + D.at(start)) / 2;
  if (!(ws > 0 && we > 0)) return null;
  const uc = (U.at(end) - U.at(start)) / mid / k, dc = (D.at(end) - D.at(start)) / mid / k, tight = we <= 0.7 * ws;
  const name = Math.abs(uc) <= 0.03 && Math.abs(dc) <= 0.03 ? "Rectangle" : !tight ? "" : Math.abs(dc) <= 0.025 && uc <= -0.05 ? "Descending triangle"
    : uc <= -0.03 && dc >= 0.03 ? "Symmetrical triangle" : uc <= -0.06 && dc < -0.025 ? "Falling wedge" : "";
  const height = name === "Rectangle" ? (ws + we) / 2 : ws;
  if (!name || !between(height / mid, 0.06 * k, 0.4 * k)) return null;
  const up = name !== "Descending triangle", X = up ? U : D, H = hs[hs.length - 1], L = ls[ls.length - 1];
  let h = 0, l = 0;
  const word = (x: number) => (Math.abs(x) <= 0.03 ? "flat" : x > 0 ? "rising" : "falling");
  return {
    name, side: up ? "up" : "down", start, height, stop: up ? L.p : H.p,
    points: q.map(x => ({ i: x.i, p: x.p, label: x.t === "H" ? `High ${++h}` : `Low ${++l}` })),
    outline: [U, D].map(f => [{ i: start, p: f.at(start) }, { i: end, p: f.at(end) }]), line: { i: start, p: X.at(start), slope: X.m },
    fit: clamp(1 - (off / (0.02 * k) + out / Math.max(1, span * 0.05)) / 2),
    facts: [`price turned five times between a ${word(uc)} upper line and a ${word(dc)} lower line`, name === "Rectangle" ? `the range is ${pc(height / mid)} tall` : `the gap between the lines shrank by ${pc(1 - we / ws)}`],
  };
}
/** Last bar on which a shape may still break out: the waiting limit, or where converging lines meet. */
function expiry(s: Shape, last: number) {
  if (s.outline.length < 2) return last + WAIT;
  const [u, d] = s.outline, g0 = u[0].p - d[0].p, g1 = u[1].p - d[1].p;
  return g1 < g0 * 0.7 ? Math.min(last + WAIT, u[0].i + (g0 * (u[1].i - u[0].i)) / (g0 - g1)) : last + WAIT;
}
/** The three patterns whose rules look back from bar i. */
function windowShape(kind: "triangle" | "flag" | "cup", H: number[], L: number[], C: number[], i: number, broke: (level: number) => boolean): Shape | null {
  const flat = (at: At) => ({ i: at.i, p: at.p, slope: 0 }), l = (a: At, label: string) => ({ i: a.i, p: a.p, label });
  if (kind === "triangle") {
    const t = triangleShape(H, L, i); if (!t || !broke(t.top)) return null;
    const z = t.hits[t.hits.length - 1], [a, , c] = t.lows, first = Math.min(t.hits[0].i, a.i);
    const spread = t.hits.reduce((s, x) => s + 1 - x.p / t.top, 0) / t.hits.length;
    return { name: "Ascending triangle", side: "up", start: first, height: t.top - a.p, stop: c.p, line: { i: first, p: t.top, slope: 0 }, fit: clamp(1 - spread / 0.02),
      points: [l(t.hits[0], "Top touch"), l(z, "Top touch"), ...t.lows.map((x, n) => l(x, `Low ${n + 1}`))], outline: [[{ i: first, p: t.top }, { i: z.i, p: t.top }], t.lows],
      facts: [`price came within 2% of the same top on ${t.hits.length} bars`, `the lows rose ${pc(c.p / a.p - 1)} over the pattern`] };
  }
  if (kind === "flag") {
    const f = flagShape(H, L, C, i, broke); if (!f) return null;
    const a = i - f.F, drop = 1 - f.low.p / f.pole.p;
    return { name: "Flag / pennant", side: "up", start: f.base.i, height: f.pole.p - f.base.p, stop: f.low.p, line: flat(f.high), fit: clamp(1 - drop / 0.12),
      points: [l(f.base, "Pole start"), l(f.pole, "Pole top"), l(f.low, "Flag low")], outline: [[f.base, f.pole], [{ i: a, p: f.high.p }, { i: i - 1, p: f.high.p }], [{ i: a, p: f.low.p }, { i: i - 1, p: f.low.p }]],
      facts: [`price rose ${pc(f.pole.p / f.base.p - 1)} in the pole`, `it then paused for ${f.F} bars and gave back at most ${pc(drop)}`] };
  }
  for (const W of [60, 90, 130]) {
    const c = cupShape(H, L, i, W); if (!c || !broke(c.rim.p) || c.handle.i <= c.rim.i) continue; // the handle must follow the right rim
    const depth = 1 - c.bottom.p / c.left.p, pos = (c.bottom.i - c.left.i) / (c.rim.i - c.left.i), curve: At[] = [];
    // Smooth cup for drawing: left rim down to the low and up to the right rim.
    for (let j = c.left.i; j <= c.rim.i; j++) {
      const left = j <= c.bottom.i, r = left ? c.left : c.rim, u = (c.bottom.i - j) / (c.bottom.i - r.i);
      curve.push({ i: j, p: c.bottom.p + (r.p - c.bottom.p) * u * u });
    }
    return { name: "Cup and handle", side: "up", start: c.left.i, height: c.rim.p - c.bottom.p, stop: c.handle.p, line: flat(c.rim),
      fit: clamp(1 - (Math.abs(c.rim.p / c.left.p - 1) / 0.05 + Math.abs(pos - 0.5) / 0.5) / 2),
      points: [l(c.left, "Left rim"), l(c.bottom, "Cup low"), l(c.rim, "Right rim"), l(c.handle, "Handle")], outline: [curve, [c.rim, c.handle]],
      facts: [`the cup is ${pc(depth)} deep and the rims are ${pc(c.rim.p / c.left.p - 1)} apart`, `the handle pulled back ${pc(1 - c.handle.p / c.rim.p)}`] };
  }
  return null;
}
const WINDOW = [["triangle", "Ascending triangle breakout"], ["flag", "Flag / pennant breakout"], ["cup", "Cup and handle breakout"]] as const;

/** Every breakout in the history, plus shapes still waiting on the last bar. Uses only bars up to each breakout. */
export function scan(B: Bar[], scale: Scale = DAILY): { events: Event[]; waiting: Event[] } {
  const n = B.length, H = B.map(b => b.h), L = B.map(b => b.l), C = B.map(b => b.c), v20 = sma(B.map(b => b.v), 20);
  const raw: Event[] = [], waiting: Event[] = [];
  const make = (s: Shape, at: number): Event => { const level = lineAt(s, at); return { ...s, at, level, targets: targetsOf(s, level) }; };
  for (const thr of scale.thr) {
    const P = pivots(B, thr);
    P.forEach((last, z) => {
      const three = z >= 2 ? P.slice(z - 2, z + 1) : null, five = z >= 4 ? P.slice(z - 4, z + 1) : null;
      for (const s of [three && double(B, three, scale.k), five && headShoulders(B, five, scale.k), five && channel(B, five, scale.k)]) {
        if (!s) continue;
        const up = s.side === "up", end = expiry(s, last.i);
        let open = true;
        for (let i = last.i + 1; open && i < n; i++) {
          if (i > end) { open = false; break; }
          if (up ? C[i] > lineAt(s, i) : C[i] < lineAt(s, i)) {
            // Upside breakouts need volume, as in patterns.ts. Breakdowns do not.
            if (i >= last.seen && i >= 210 && (!up || B[i].v > 1.5 * v20[i - 1])) raw.push(make(s, i));
            open = false;
          } else if (up ? L[i] < s.stop : H[i] > s.stop) open = false;
        }
        if (open && n > last.seen) waiting.push(make(s, n - 1));
      }
    });
  }
  const signals = patternSignals(B);
  for (const [kind, name] of WINDOW) {
    for (const g of signals) if (g.name === name) {
      const s = windowShape(kind, H, L, C, g.i, x => C[g.i] > x && C[g.i - 1] <= x);
      if (s) raw.push(make(s, g.i));
    }
    const s = n >= 210 ? windowShape(kind, H, L, C, n, x => C[n - 1] <= x) : null;
    if (s) waiting.push(make(s, n - 1));
  }
  raw.sort((a, b) => a.at - b.at || b.fit - a.fit);
  const lastAt: Record<string, number> = {}, events: Event[] = [];
  for (const e of raw) if (e.at - (lastAt[e.name] ?? -99) >= GAP) { events.push(e); lastAt[e.name] = e.at; }
  return { events, waiting };
}
/** First bar after a breakout on which the stop, target 1 or target 2 was touched. If one bar touches both, the stop counts. */
export function follow(B: Bar[], e: { at: number; side: "up" | "down"; stop: number; targets: [number, number] }, until = B.length - 1) {
  const up = e.side === "up"; let hit1 = false;
  for (let j = e.at + 1; j <= Math.min(until, B.length - 1); j++) {
    if (up ? B[j].l <= e.stop : B[j].h >= e.stop) return { hit1, hit2: false, stopped: true };
    if (up ? B[j].h >= e.targets[0] : B[j].l <= e.targets[0]) hit1 = true;
    if (up ? B[j].h >= e.targets[1] : B[j].l <= e.targets[1]) return { hit1: true, hit2: true, stopped: false };
  }
  return { hit1, hit2: false, stopped: false };
}
/** Forming patterns and live breakouts from the last 60 bars, clearest first, one per name and stage. */
export function chartPatterns(B: Bar[], scale: Scale = DAILY, done = B.length): Found[] {
  // Only the first `done` bars are finished. An unfinished one can hit a stop or target, but its close cannot confirm a breakout.
  const { events, waiting } = scan(B.slice(0, done), scale), n = B.length, alive = (e: Event) => B.slice(done).every(b => (e.side === "up" ? b.l >= e.stop : b.h <= e.stop));
  const out: Found[] = waiting.filter(alive).map(e => ({ ...e, stage: "forming", hit1: false }));
  for (const e of events) {
    if (e.at < n - RECENT) continue;
    const f = follow(B, e);
    if (!f.stopped && !f.hit2) out.push({ ...e, stage: "confirmed", hit1: f.hit1 });
  }
  const score = (f: Found) => f.fit - (f.stage === "confirmed" ? (n - 1 - f.at) / 200 : 0);
  out.sort((a, b) => score(b) - score(a));
  return out.filter((f, k) => out.findIndex(x => x.name === f.name && x.stage === f.stage) === k);
}
