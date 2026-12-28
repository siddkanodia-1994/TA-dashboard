import type { Bar } from "./indicators";
import { type Point, RETRACE } from "./elliott";
import type { Big } from "./bigpicture";
// The A-B-C correction that follows a finished five-wave move, read one wave at a time.
// A wave gets a price only once the wave before it has ended. Until then only the usual zone for the whole correction is given.
/** "A": the first leg is still running. "B": price has turned from A. "C": B has ended. "done": price has also turned from C. */
export type CorrectionStage = "A" | "B" | "C" | "done";
export type Correction = {
  stage: CorrectionStage; /** Direction of the correction, against the five waves. */ dir: "up" | "down"; /** End of wave 5. */ from: Point;
  /** The last one present is still moving, unless the stage is "done", and carries a question mark. */ a: Point | null; b: Point | null; c: Point | null;
  /** Prices at which 38.2% and 61.8% of the five waves are given back. */ zone: [number, number]; /** End of wave 4 inside the five. */ four: number;
  /** Usual end of wave B: 38.2% to 78.6% of A given back. */ bZone: [number, number] | null; /** Share of A that B gave back. */ back: number | null; /** B gave back at least 90% of A. */ flat: boolean;
  /** Where C would be `k` times A. Only levels past the end of A, because C has to pass it. */ targets: { k: number; p: number }[];
};
export const C_SIZES = [0.618, 1, 1.618] as const;
const LONGEST_C = 2.618;
/** Swing sizes to try. Waves of a correction are smaller than the waves around it, so these go below the sizes used for the main count. */
export const CORRECTION_SWINGS = { daily: [0.12, 0.08], weekly: [0.22, 0.15, 0.1] } as const;
const ORDER = ["A", "B", "C", "done"];
type Five = { start: { p: number }; four: { p: number }; five: { i: number; p: number } };
/** The correction since `five.five` at one swing size. Null when price has gone past the end of wave 5, because that wave is then still running. */
export function correction(B: Bar[], f: Five, swing: number): Correction | null {
  const top = f.five, s = top.p > f.start.p ? 1 : -1, range = Math.abs(top.p - f.start.p);
  // Seen from a rise: `far` is how deep a bar went, `near` how high it came back.
  const far = (b: Bar) => (s === 1 ? b.l : b.h), near = (b: Bar) => (s === 1 ? b.h : b.l), deeper = (x: number, y: number) => (x - y) * s < 0;
  const turned = (from: number, to: number) => (to / from - 1) * s > swing, fell = (from: number, to: number) => (1 - to / from) * s > swing;
  type Wave = Point | null; // "as Wave" below: the compiler does not see that bounce() changes high
  let a = null as Wave, b = null as Wave, c = null as Wave, high = null as Wave, stage: CorrectionStage = "A";
  const share = (h: Point, l: Point) => Math.abs(h.p - l.p) / Math.abs(top.p - l.p);
  for (let i = top.i + 1; i < B.length; i++) {
    const lo = far(B[i]), hi = near(B[i]); if (deeper(top.p, hi)) return null;
    const last: Wave = c ?? a, bounce = () => { if (last && i > last.i && (!high || deeper(high.p, hi))) high = { i, p: hi, label: "" }; };
    // A bar that closed against the five waves most likely made its near end first.
    if ((B[i].c - B[i].o) * s < 0) bounce();
    if (last && !deeper(lo, last.p)) { bounce(); continue; }
    // A new low after a real bounce is wave C. Without one, the first leg is still running.
    const peak = high as Wave, low: Point = { i, p: lo, label: c ? "C" : "A" };
    if (c) c = low;
    else if (a && peak && turned(a.p, peak.p) && share(peak, a) >= RETRACE[0]) { b = { ...peak, label: "B" }; c = { ...low, label: "C" }; }
    else a = low;
    // C is hardly ever longer than this. When it is, the first swing was too small to be A, and the whole move is still the first leg.
    if (a && b && c && Math.abs(b.p - c.p) > LONGEST_C * Math.abs(top.p - a.p)) { a = { ...c, label: "A" }; b = c = null; }
    high = null;
  }
  if (c) stage = high && turned(c.p, high.p) ? "done" : "C";
  else if (a && high && turned(a.p, high.p)) {
    stage = "B"; b = { ...high, label: "B" };
    let low: Point | null = null; for (let i = b.i + 1; i < B.length; i++) if (!low || deeper(far(B[i]), low.p)) low = { i, p: far(B[i]), label: "C" };
    if (low && fell(b.p, low.p) && share(b, a) >= RETRACE[0]) { stage = "C"; c = low; }
  }
  const open = stage === "done" ? null : stage === "A" ? a : stage === "B" ? b : c; if (open) open.label += "?";
  const size = a ? Math.abs(top.p - a.p) : 0, at = (from: number, x: number) => from - s * x;
  return {
    stage, dir: s === 1 ? "down" : "up", from: { ...top, label: "" }, a, b, c, zone: [at(top.p, RETRACE[0] * range), at(top.p, 0.618 * range)], four: f.four.p,
    bZone: stage === "B" ? [a!.p + s * RETRACE[0] * size, a!.p + s * RETRACE[1] * size] : null, back: a && b ? share(b, a) : null, flat: !!(a && b) && share(b, a) >= 0.9,
    targets: stage === "C" ? C_SIZES.map(k => ({ k, p: at(b!.p, k * size) })).filter(t => t.p > 0 && deeper(t.p, a!.p)) : [],
  };
}
/** The swing size that shows the most finished waves, the largest first on a tie. */
export function readCorrection(B: Bar[], f: Five, sizes: readonly number[]): Correction | null {
  let best: Correction | null = null;
  for (const x of sizes) { const c = correction(B, f, x); if (c && (!best || ORDER.indexOf(c.stage) > ORDER.indexOf(best.stage))) best = c; }
  return best;
}
/** The correction after the finished five waves in a bigger count: the move before it, or else wave (1) itself. */
export function bigCorrection(b: Big, B: Bar[], sizes: readonly number[]): { c: Correction; /** The five waves are the move before the count, not its wave (1). */ before: boolean } | null {
  const read = (start: Point, points: Point[], before: boolean) => {
    const c = readCorrection(B, { start, four: points[3], five: points[4] }, sizes), end = c && [c.a, c.c].reduce((x, p) => (p ? Math.max(x, Math.abs(p.p - points[4].p)) : x), 0);
    // Beyond 78.6% the move has mostly been given back, which is no longer a normal correction.
    return c && end! <= RETRACE[1] * Math.abs(points[4].p - start.p) ? { c, before } : null;
  };
  if (!b.trend && b.prior.kind === "five") { const c = read(b.start, b.prior.points, true); if (c) return c; }
  return b.one && (b.stage === "wave 2" || b.stage === "wave 3 possible") && b.insideOne.kind === "five" ? read(b.origin, b.insideOne.points, false) : null;
}
