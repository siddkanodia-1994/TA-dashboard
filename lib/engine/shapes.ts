import { Bar, sma } from "./indicators";
import { pivots, Pivot } from "./elliott";
import { triangleShape, flagShape, cupShape } from "./patterns";
// Chart patterns with their outline, breakout line, stop and measured-move targets.
// Flags, cups and short ascending triangles use the shape rules in patterns.ts, at more sizes and without its volume rule (the cup must also have its handle
// after the right rim). Rounding bottoms are a fitted curve. The rest are built from zigzag pivots.
// Rectangles, symmetrical triangles and broadening patterns can break either way, so each is tracked as two shapes: the second is named "... breakdown".
type At = { i: number; p: number };
export type Shape = {
  name: string; side: "up" | "down"; start: number;
  points: (At & { label: string })[]; outline: At[][];
  /** Breakout line: price at bar i. Flat for most patterns, sloped for wedges and necklines. */
  line: { i: number; p: number; slope: number };
  height: number; stop: number; fit: number; facts: string[];
};
/** `volume` is the breakout bar's volume over the average of the 20 bars before it. */
export type Event = Shape & { at: number; level: number; targets: [number, number]; volume: number };
/** `below` is the breakdown level of a forming shape that can still break either way. `back` is true if the last close is back on the wrong side of the breakout level. */
export type Found = Event & { stage: "forming" | "confirmed"; hit1: boolean; back: boolean; below?: number };
/** cups: [window, handle] in bars. rounds: windows for rounding bottoms. min: bars of history before the first breakout. */
export type Scale = { thr: number[]; k: number; min: number; flags: boolean; leastCup: number; cups: [number, number][]; rounds: number[] };
// Published cups last 7 to 65 weeks. Flags and pennants last three weeks at most, so they exist only on daily charts.
export const DAILY: Scale = { thr: [0.04, 0.07], k: 1, min: 60, flags: true, leastCup: 35, cups: [[45, 6], [60, 10], [90, 10], [130, 10], [130, 20], [200, 20], [200, 35], [260, 25], [260, 45], [325, 30], [325, 55]], rounds: [55, 65, 76, 90, 105, 124, 145, 170, 200, 235, 276, 325] };
export const WEEKLY: Scale = { thr: [0.08, 0.12], k: 1.6, min: 40, flags: false, leastCup: 7, cups: [[20, 3], [30, 4], [45, 6], [65, 8], [90, 10]], rounds: [20, 23, 27, 32, 38, 45, 53, 62, 73, 86, 104] };
export const WAIT = 40; // bars a finished shape may wait for its breakout, or half its own length if that is longer
/** Breakouts on at least this many times normal volume are called strong. Lighter ones still count. */
export const STRONG = 1.5;
/** A broadening pattern must already be this wide at its start, as a share of its end. Lines that open from a point run away from price. */
const OPEN = 0.15;
/** Widening lines are followed until the gap between them is this many times what it was at the last turn. */
const RUNAWAY = 1.35;
/** A forming pattern with its breakout level further from price than this (times the scale's k) is not listed. In practice only widening lines get there. */
const REACH = 0.2;
const GAP = 20, RECENT = 60, TREND = 60, LONG = 260;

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
  if (gap > 0.03 * k || !between(height / base, 0.08 * k, 0.35 * k) || !between(span, 12, 200) || !between(mid, 0.2, 0.8)) return null;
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
  if (uneven > 0.06 * k || Math.abs(n2.p / n1.p - 1) > 0.06 * k || !between(time, 0.4, 2.5) || !between(span, 25, 200)) return null;
  if (!cameFrom(B, ls.i, neck(ls.i), up)) return null;
  return {
    name: up ? "Inverse head and shoulders" : "Head and shoulders", side: up ? "up" : "down", start: ls.i, height, stop: rs.p,
    points: [{ i: ls.i, p: ls.p, label: "Left shoulder" }, { i: hd.i, p: hd.p, label: "Head" }, { i: rs.i, p: rs.p, label: "Right shoulder" }],
    outline: [[ls, n1, hd, n2, rs]], line: { i: n1.i, p: n1.p, slope }, fit: clamp(1 - (uneven / (0.06 * k) + Math.abs(Math.log(time)) / Math.log(2.5)) / 2),
    facts: [`the head is ${pc(height / hd.p)} ${up ? "below" : "above"} the neckline`, `the shoulders are ${pc(uneven)} apart in price`],
  };
}
/** Three highs or lows at one price, with the breakout beyond the further of the two swings between them. */
function triple(B: Bar[], q: Pivot[], k: number): Shape | null {
  const [a, m1, b, m2, c] = q, up = a.t === "L", s = up ? 1 : -1, ends = [a.p, b.p, c.p], base = up ? Math.min(...ends) : Math.max(...ends);
  const far = (m1.p - m2.p) * s > 0 ? m1 : m2, height = (far.p - base) * s, gap = Math.max(...ends) / Math.min(...ends) - 1, span = c.i - a.i, mid = (b.i - a.i) / span;
  if (gap > 0.03 * k || !between(height / base, 0.08 * k, 0.35 * k) || Math.abs(m1.p / m2.p - 1) > 0.08 * k || !between(span, 25, LONG) || !between(mid, 0.25, 0.75)) return null;
  if (!cameFrom(B, a.i, far.p, up)) return null;
  const w = up ? "Bottom" : "Top";
  return {
    name: up ? "Triple bottom" : "Triple top", side: up ? "up" : "down", start: a.i, height, stop: base,
    points: [a, b, c].map((x, n) => ({ i: x.i, p: x.p, label: `${w} ${n + 1}` })), outline: [[a, m1, b, m2, c]], line: { i: far.i, p: far.p, slope: 0 },
    fit: clamp(1 - (gap / (0.03 * k) + Math.abs(mid - 0.5) / 0.25) / 2),
    facts: [`the three ${up ? "lows" : "highs"} are within ${pc(gap)} of each other over ${span} bars`, `the ${up ? "highest peak" : "lowest dip"} between them is ${pc(height / base)} away`],
  };
}
export const BREAKDOWN = " breakdown";
/** Five alternating touches between two straight lines: triangle, wedge, rectangle or broadening pattern. Shapes that can break either way give two. */
function channel(B: Bar[], q: Pivot[], k: number): Shape[] {
  const hs = q.filter(x => x.t === "H"), ls = q.filter(x => x.t === "L"), start = q[0].i, end = q[4].i, span = end - start;
  if (!between(span, 20, LONG)) return [];
  const fitLine = (a: Pivot[]) => { const z = a[a.length - 1], m = (z.p - a[0].p) / (z.i - a[0].i); return { m, at: (i: number) => a[0].p + m * (i - a[0].i) }; };
  const U = fitLine(hs), D = fitLine(ls), three = hs.length === 3 ? hs : ls, off = Math.abs((hs.length === 3 ? U : D).at(three[1].i) / three[1].p - 1);
  if (off > 0.02 * k) return [];
  let out = 0;
  for (let i = start; i <= end; i++) if (B[i].c > U.at(i) * 1.01 || B[i].c < D.at(i) * 0.99) out++;
  if (out > span * 0.05) return [];
  const ws = U.at(start) - D.at(start), we = U.at(end) - D.at(end), mid = (U.at(start) + D.at(start)) / 2;
  if (!(ws > 0 && we > 0)) return [];
  const uc = (U.at(end) - U.at(start)) / mid / k, dc = (D.at(end) - D.at(start)) / mid / k, tight = we <= 0.7 * ws;
  const name = Math.abs(uc) <= 0.03 && Math.abs(dc) <= 0.03 ? "Rectangle" : we >= 1.4 * ws && ws >= OPEN * we && uc >= 0.03 && dc <= -0.03 ? "Broadening pattern" : !tight ? ""
    : Math.abs(dc) <= 0.025 && uc <= -0.05 ? "Descending triangle" : Math.abs(uc) <= 0.025 && dc >= 0.05 ? "Ascending triangle"
    : uc <= -0.03 && dc >= 0.03 ? "Symmetrical triangle" : uc <= -0.06 && dc < -0.025 ? "Falling wedge" : dc >= 0.06 && uc > 0.025 ? "Rising wedge" : "";
  const height = name === "Rectangle" ? (ws + we) / 2 : name === "Broadening pattern" ? we : ws;
  if (!name || !between(height / mid, 0.06 * k, 0.4 * k)) return [];
  const H = hs[hs.length - 1], L = ls[ls.length - 1], word = (x: number) => (Math.abs(x) <= 0.03 ? "flat" : x > 0 ? "rising" : "falling");
  const make = (up: boolean, title: string): Shape => {
    const X = up ? U : D; let h = 0, l = 0;
    return {
      name: title, side: up ? "up" : "down", start, height, stop: up ? L.p : H.p,
      points: q.map(x => ({ i: x.i, p: x.p, label: x.t === "H" ? `High ${++h}` : `Low ${++l}` })),
      outline: [U, D].map(f => [{ i: start, p: f.at(start) }, { i: end, p: f.at(end) }]), line: { i: start, p: X.at(start), slope: X.m },
      fit: clamp(1 - (off / (0.02 * k) + out / Math.max(1, span * 0.05)) / 2),
      facts: [`price turned five times between a ${word(uc)} upper line and a ${word(dc)} lower line`, name === "Rectangle" ? `the range is ${pc(height / mid)} tall` : name === "Broadening pattern" ? `the gap between the lines grew by ${pc(we / ws - 1)}` : `the gap between the lines shrank by ${pc(1 - we / ws)}`],
    };
  };
  if (name === "Rectangle" || name === "Symmetrical triangle" || name === "Broadening pattern") return [make(true, name), make(false, name + BREAKDOWN)];
  return [make(name !== "Descending triangle" && name !== "Rising wedge", name)];
}
/** Last bar on which a shape may still break out: the waiting limit, or where converging lines meet, or where widening lines have run too far. */
function expiry(s: Shape, last: number) {
  const wait = Math.max(WAIT, (last - s.start) / 2);
  if (s.outline.length < 2) return last + wait;
  const [u, d] = s.outline, g0 = u[0].p - d[0].p, g1 = u[1].p - d[1].p;
  if (g1 > g0 * 1.4) return Math.min(last + wait, u[1].i + ((RUNAWAY - 1) * g1 * (u[1].i - u[0].i)) / (g1 - g0));
  return g1 < g0 * 0.7 ? Math.min(last + wait, u[0].i + (g0 * (u[1].i - u[0].i)) / (g0 - g1)) : last + wait;
}
type Kind = "triangle" | "flag" | "bear" | "cup" | "round";
type Series = { H: number[]; L: number[]; C: number[]; /** Prices turned upside down (1 / price), so a falling flag can use the rising flag's rule. */ flip: { H: number[]; L: number[]; C: number[] } };
/** How much of the closes' movement from bar a to bar b follows one U-shaped curve (0 to 1), and where the curve turns (0 to 1 along it). */
function bowl(C: number[], a: number, b: number): { fit: number; turn: number } {
  const n = b - a + 1, y = C.slice(a, b + 1).map(Math.log), x = y.map((_, j) => (2 * j) / (n - 1) - 1), sum = (f: (j: number) => number) => x.reduce((s, _, j) => s + f(j), 0);
  const m = sum(j => y[j]) / n, x2 = sum(j => x[j] ** 2), q = x2 / n, sq = sum(j => (x[j] ** 2 - q) ** 2), b1 = sum(j => x[j] * y[j]) / x2, b2 = sum(j => (x[j] ** 2 - q) * y[j]) / sq;
  const total = sum(j => (y[j] - m) ** 2), left = sum(j => (y[j] - m - b1 * x[j] - b2 * (x[j] ** 2 - q)) ** 2);
  return { fit: b2 > 0 && total > 0 ? 1 - left / total : 0, turn: b2 > 0 ? (1 - b1 / (2 * b2)) / 2 : -1 };
}
/** The patterns whose rules look back from bar i. `broke` says whether bar i counts for a breakout level. */
function windowShape(kind: Kind, S: Series, i: number, scale: Scale, broke: (level: number) => boolean): Shape | null {
  const { H, L, C } = S, flat = (at: At) => ({ i: at.i, p: at.p, slope: 0 }), l = (a: At, label: string) => ({ i: a.i, p: a.p, label });
  if (kind === "triangle") {
    if (i < 40) return null;
    const t = triangleShape(H, L, i); if (!t || !broke(t.top)) return null;
    const z = t.hits[t.hits.length - 1], [a, , c] = t.lows, first = Math.min(t.hits[0].i, a.i);
    const spread = t.hits.reduce((s, x) => s + 1 - x.p / t.top, 0) / t.hits.length;
    return { name: "Ascending triangle", side: "up", start: first, height: t.top - a.p, stop: c.p, line: { i: first, p: t.top, slope: 0 }, fit: clamp(1 - spread / 0.02),
      points: [l(t.hits[0], "Top touch"), l(z, "Top touch"), ...t.lows.map((x, n) => l(x, `Low ${n + 1}`))], outline: [[{ i: first, p: t.top }, { i: z.i, p: t.top }], t.lows],
      facts: [`price came within 2% of the same top on ${t.hits.length} bars`, `the lows rose ${pc(c.p / a.p - 1)} over the pattern`] };
  }
  if (kind === "flag" || kind === "bear") {
    const up = kind === "flag", X = up ? S : S.flip, real = (a: At): At => (up ? a : { i: a.i, p: 1 / a.p });
    const f = flagShape(X.H, X.L, X.C, i, x => broke(up ? x : 1 / x)); if (!f) return null;
    // For a falling flag "high" is the flag's low, "low" its high, and the pole runs down.
    const a = i - f.F, base = real(f.base), pole = real(f.pole), edge = real(f.high), back = real(f.low), drop = Math.abs(1 - back.p / pole.p);
    return { name: up ? "Flag / pennant" : "Bear flag / pennant", side: up ? "up" : "down", start: base.i, height: Math.abs(pole.p - base.p), stop: back.p, line: flat(edge), fit: clamp(1 - drop / 0.12),
      points: [l(base, "Pole start"), l(pole, up ? "Pole top" : "Pole end"), l(back, up ? "Flag low" : "Flag high")], outline: [[base, pole], [{ i: a, p: edge.p }, { i: i - 1, p: edge.p }], [{ i: a, p: back.p }, { i: i - 1, p: back.p }]],
      facts: [`price ${up ? "rose" : "fell"} ${pc(pole.p / base.p - 1)} in the pole`, `it then paused for ${f.F} bars and gave back at most ${pc(drop)}`] };
  }
  const curveTo = (left: At, bottom: At, rim: At) => {
    const curve: At[] = [];
    // Smooth cup for drawing: left rim down to the low and up to the right rim.
    for (let j = left.i; j <= rim.i; j++) {
      const r = j <= bottom.i ? left : rim, u = (bottom.i - j) / (bottom.i - r.i || 1);
      curve.push({ i: j, p: bottom.p + (r.p - bottom.p) * u * u });
    }
    return curve;
  };
  // A left rim is a real peak, not just the first bar of the window on the way down.
  const peak = (a: At) => H.slice(Math.max(0, a.i - 5), a.i).every(x => x <= a.p);
  if (kind === "cup") {
    for (const [W, hl] of scale.cups) {
      const c = cupShape(H, L, i, W, hl, scale.leastCup); if (!c || !broke(c.rim.p) || c.handle.i <= c.rim.i || !peak(c.left)) continue; // the handle must follow the right rim
      const depth = 1 - c.bottom.p / c.left.p, pos = (c.bottom.i - c.left.i) / (c.rim.i - c.left.i);
      if (c.handle.p < (c.rim.p + c.bottom.p) / 2) continue; // the handle belongs in the upper half of the cup
      return { name: "Cup and handle", side: "up", start: c.left.i, height: c.rim.p - c.bottom.p, stop: c.handle.p, line: flat(c.rim),
        fit: clamp(1 - (Math.abs(c.rim.p / c.left.p - 1) / 0.05 + Math.abs(pos - 0.5) / 0.5) / 2),
        points: [l(c.left, "Left rim"), l(c.bottom, "Cup low"), l(c.rim, "Right rim"), l(c.handle, "Handle")], outline: [curveTo(c.left, c.bottom, c.rim), [c.rim, c.handle]],
        facts: [`the cup is ${pc(depth)} deep and the rims are ${pc(c.rim.p / c.left.p - 1)} apart`, `the handle pulled back ${pc(1 - c.handle.p / c.rim.p)}`] };
    }
    return null;
  }
  for (const W of scale.rounds) {
    if (i < W) continue;
    const top = (x: number, y: number) => { let k = x; for (let j = x + 1; j < y; j++) if (H[j] > H[k]) k = j; return { i: k, p: H[k] }; };
    const left = top(i - W, i - W + Math.ceil(W * 0.15)); if (!broke(left.p) || !peak(left)) continue;
    let k = left.i; for (let j = left.i + 1; j < i; j++) if (L[j] < L[k]) k = j;
    const bottom = { i: k, p: L[k] }, depth = 1 - bottom.p / left.p, last = { i: i - 1, p: C[i - 1] };
    // Price must still be close to the rim, and must not have been above it since the left side.
    if (!between(depth, 0.12, 0.5) || last.p < left.p * 0.93 || top(left.i + 1, i).p > left.p) continue;
    const u = bowl(C, left.i, i - 1); if (u.fit < 0.8 || !between(u.turn, 0.35, 0.65)) continue;
    let s = i - 1; for (let j = i - Math.ceil(W * 0.15); j < i; j++) if (L[j] < L[s]) s = j;
    return { name: "Rounding bottom", side: "up", start: left.i, height: left.p - bottom.p, stop: L[s], line: flat(left), fit: clamp((u.fit - 0.8) / 0.2),
      points: [l(left, "Left rim"), l(bottom, "Low")], outline: [curveTo(left, bottom, last)],
      facts: [`price fell ${pc(depth)} and recovered over ${i - left.i} bars`, `a smooth bowl shape explains ${Math.round(u.fit * 100)}% of the movement`] };
  }
  return null;
}
const WINDOW: Kind[] = ["triangle", "flag", "bear", "cup", "round"];

/** Every breakout in the history, plus shapes still waiting on the last bar. Uses only bars up to each breakout. */
export function scan(B: Bar[], scale: Scale = DAILY): { events: Event[]; waiting: Event[] } {
  const n = B.length, H = B.map(b => b.h), L = B.map(b => b.l), C = B.map(b => b.c), v20 = sma(B.map(b => b.v), 20);
  const S: Series = { H, L, C, flip: { H: L.map(x => 1 / x), L: H.map(x => 1 / x), C: C.map(x => 1 / x) } }, kinds = WINDOW.filter(k => scale.flags || (k !== "flag" && k !== "bear"));
  const raw: Event[] = [], waiting: Event[] = [];
  const make = (s: Shape, at: number): Event => { const level = lineAt(s, at); return { ...s, at, level, targets: targetsOf(s, level), volume: B[at].v / v20[at - 1] }; };
  for (const thr of scale.thr) {
    const P = pivots(B, thr);
    P.forEach((last, z) => {
      const three = z >= 2 ? P.slice(z - 2, z + 1) : null, five = z >= 4 ? P.slice(z - 4, z + 1) : null, trio = five && triple(B, five, scale.k);
      // A triple top or bottom already covers the double inside it and the same break of the rectangle around it.
      const covered = (s: Shape) => trio?.side === s.side && /^(Double|Rectangle)/.test(s.name);
      for (const s of [trio, three && double(B, three, scale.k), five && headShoulders(B, five, scale.k), ...(five ? channel(B, five, scale.k) : [])]) {
        if (!s || covered(s)) continue;
        const up = s.side === "up", end = expiry(s, last.i);
        let open = true;
        for (let i = last.i + 1; open && i < n; i++) {
          if (i > end) { open = false; break; }
          if (up ? C[i] > lineAt(s, i) : C[i] < lineAt(s, i)) {
            if (i >= last.seen && i >= scale.min) raw.push(make(s, i));
            open = false;
          } else if (up ? L[i] < s.stop : H[i] > s.stop) open = false;
        }
        if (open && n > last.seen) waiting.push(make(s, n - 1));
      }
    });
  }
  for (const kind of kinds) {
    const down = kind === "bear";
    for (let i = scale.min; i < n; i++) {
      const s = windowShape(kind, S, i, scale, x => (down ? C[i] < x && C[i - 1] >= x : C[i] > x && C[i - 1] <= x));
      if (s) raw.push(make(s, i));
    }
    const s = n >= scale.min ? windowShape(kind, S, n, scale, x => (down ? C[n - 1] >= x : C[n - 1] <= x)) : null;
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
/** First bar after a breakout that closed back past the breakout level, if that came before the stop and target 2. */
export function slipBack(B: Bar[], e: Event): number | null {
  const up = e.side === "up";
  for (let j = e.at + 1; j < B.length; j++) {
    if (up ? B[j].l <= e.stop || B[j].h >= e.targets[1] : B[j].h >= e.stop || B[j].l <= e.targets[1]) return null;
    if (up ? B[j].c < e.level : B[j].c > e.level) return j;
  }
  return null;
}
/** Forming patterns and live breakouts from the last 60 bars, one per name and stage. Clear, close and recent ones come first. */
export function chartPatterns(B: Bar[], scale: Scale = DAILY, done = B.length): Found[] {
  // Only the first `done` bars are finished. An unfinished one can hit a stop or target, but its close cannot confirm a breakout.
  const { events, waiting } = scan(B.slice(0, done), scale), n = B.length, price = B[n - 1].c, alive = (e: Event) => B.slice(done).every(b => (e.side === "up" ? b.l >= e.stop : b.h <= e.stop));
  const forming = waiting.filter(e => alive(e) && Math.abs(e.level / price - 1) <= REACH * scale.k), twin = (e: Event) => forming.find(x => x.name === e.name + BREAKDOWN && x.start === e.start && x.line.i === e.line.i);
  // While it forms, a shape that can break either way is shown once, with its lower level attached.
  const paired = new Set(forming.map(twin)), out: Found[] = forming.filter(e => !paired.has(e)).map(e => ({ ...e, stage: "forming", hit1: false, back: false, below: twin(e)?.level }));
  for (const e of events) {
    if (e.at < n - RECENT) continue;
    const f = follow(B, e);
    if (!f.stopped && !f.hit2) out.push({ ...e, stage: "confirmed", hit1: f.hit1, back: e.side === "up" ? price < e.level : price > e.level });
  }
  // A breakout price has fallen back from, or one still far away, matters less than its neat shape suggests.
  const score = (f: Found) => f.fit - (f.stage === "confirmed" ? (n - 1 - f.at) / 200 + (f.back ? 0.5 : 0) : 3 * Math.max(0, Math.abs(f.level / price - 1) - 0.05));
  out.sort((a, b) => score(b) - score(a));
  return out.filter((f, k) => out.findIndex(x => x.name === f.name && x.stage === f.stage) === k);
}
