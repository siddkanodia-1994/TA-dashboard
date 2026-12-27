import { Bar } from "./indicators";
import { Pivot, Point, pivots, valid, diagonal, RETRACE } from "./elliott";
// The largest count on the chart, read from price extremes instead of a fixed swing size:
// the move into the major high or low, wave (1) away from it, and wave (2) back towards it. Each leg is then split into smaller waves.
export type Legs = { kind: "five" | "three" | "none"; points: Point[] };
/**
 * "turning": the major extreme is recent and no wave (1) stands out yet. "wave 1": the first leg is still running.
 * "wave 2": wave (2) is still moving. "wave 3 possible": price has turned from wave (2). "wave 3": the move has passed wave (1).
 * "deep": the pullback gave back more than a usual wave (2).
 */
export type BigStage = "turning" | "wave 1" | "wave 2" | "wave 3 possible" | "wave 3" | "deep";
export type Big = {
  stage: BigStage; /** Direction of wave (1). */ dir: "up" | "down";
  /** The move that ended at the major extreme, split into waves. */ prior: Legs; priorPct: number;
  start: Point; origin: Point; one: Point | null; two: Point | null; three: Point | null; insideOne: Legs; insideTwo: Legs;
  /** Share of wave (1) given back, 0 to 1. */ back: number;
  /** Levels in the order price would meet them. `first` is the b wave inside wave (2), if there is one. */
  first: number | null; confirm: number | null; warning: number | null; invalid: number; targets: number[]; /** Best price since wave (2). */ best: number;
};
export const BIG_WINDOW = { daily: 520, weekly: 260 };
const ABC = ["a", "b", "c"], FIVE = ["i", "ii", "iii", "iv", "v"], ROUND = [0.6, 0.54, 0.48, 0.43, 0.39, 0.35, 0.31, 0.28, 0.25, 0.23, 0.2, 0.18, 0.16];
/** Splits a leg into five waves if some swing size gives a valid five, otherwise into three. The ends are not included. */
function split(B: Bar[], a: Point, b: Point, names = { five: FIVE, three: ABC }): Legs {
  const none: Legs = { kind: "none", points: [] }; if (b.i - a.i < 5) return none;
  const s = b.p > a.p ? 1 : -1, leg = B.slice(a.i, b.i + 1), size = Math.abs(b.p / a.p - 1);
  const end = (x: Point, i: number, t: "H" | "L"): Pivot => ({ t, i, p: x.p, seen: i });
  let three: Legs | null = null;
  for (const part of ROUND) {
    const inner = pivots(leg, size * part).filter(x => x.i > 0 && x.i < leg.length - 1);
    const q = [end(a, 0, s === 1 ? "L" : "H"), ...inner, end(b, leg.length - 1, s === 1 ? "H" : "L")];
    if (!q.every((x, k) => !k || (x.t !== q[k - 1].t && x.i > q[k - 1].i))) continue;
    const at = (labels: string[]) => q.slice(1).map((x, k) => ({ i: x.i + a.i, p: x.p, label: labels[k] }));
    const back = q.length > 2 ? Math.abs(q[2].p - q[1].p) / Math.abs(q[1].p - q[0].p) : 0;
    if (q.length === 6 && back >= RETRACE[0] && (valid(q, s) || diagonal(q, s))) return { kind: "five", points: at(names.five) };
    if (q.length === 4 && !three && back >= RETRACE[0]) three = { kind: "three", points: at(names.three) };
  }
  return three ?? none;
}
/** `swing` is the size of turn that ends a wave, such as 0.12. */
export function bigPicture(all: Bar[], swing: number, window: number): Big | null {
  const off = Math.max(0, all.length - window), n = all.length; if (n - off < 100) return null;
  const extreme = (t: "H" | "L", from: number, to = n): Point => {
    let k = from; for (let i = from; i < to; i++) if (t === "H" ? all[i].h > all[k].h : all[i].l < all[k].l) k = i;
    return { i: k, p: t === "H" ? all[k].h : all[k].l, label: "" };
  };
  const top = extreme("H", off), low = extreme("L", off), up = low.i > top.i, s = up ? 1 : -1, with_ = up ? "H" as const : "L" as const, against = up ? "L" as const : "H" as const;
  if (top.i === low.i) return null;
  const origin = up ? low : top, start = up ? top : low, price = all[n - 1].c;
  const prior = split(all, start, origin, { five: ["1", "2", "3", "4", "5"], three: ["A", "B", "C"] });
  const base = { dir: up ? "up" as const : "down" as const, prior, priorPct: origin.p / start.p - 1, start, origin: { ...origin, label: "0" }, one: null, two: null, three: null, insideOne: split(all, origin, origin), insideTwo: split(all, origin, origin), back: 0, first: null, confirm: null, warning: null, invalid: origin.p, targets: [], best: price };
  if (origin.i >= n - 2) return { ...base, stage: "turning" };
  const one = extreme(with_, origin.i + 1), size = (one.p - origin.p) * s;
  if (Math.abs(one.p / origin.p - 1) < 1.5 * swing) return { ...base, stage: "turning" };
  const project = (from: number, wave: number) => [1, 1.618].map(k => from + s * k * wave);
  const two = one.i < n - 1 ? extreme(against, one.i + 1) : null, back = two ? ((one.p - two.p) * s) / size : 0;
  const insideOne = split(all, origin, one);
  if (!two || back < 0.236) {
    // Near its extreme. A clear earlier pullback makes this wave (3) of a move that has already passed wave (1).
    const [a, b] = insideOne.kind === "three" ? insideOne.points : [], r = a && b ? ((a.p - b.p) * s) / ((a.p - origin.p) * s) : 0;
    if (a && b && r >= RETRACE[0] && r <= RETRACE[1]) {
      const wave = (a.p - origin.p) * s, o = { ...a, label: "(1)" }, w = { ...b, label: "(2)" };
      return { ...base, stage: "wave 3", one: o, two: w, three: { ...one, label: "(3)?" }, insideOne: split(all, origin, a), insideTwo: split(all, a, b), back: r, confirm: a.p, warning: a.p, invalid: b.p, targets: project(b.p, wave), best: one.p };
    }
    return { ...base, stage: "wave 1", one: { ...one, label: "(1)?" }, insideOne, back };
  }
  const insideTwo = split(all, one, two), turned = Math.abs(all.slice(two.i).reduce((x, b) => up ? Math.max(x, b.h) : Math.min(x, b.l), two.p) / two.p - 1) > swing;
  const b = insideTwo.kind === "three" ? insideTwo.points[1].p : null;
  // The last swing inside wave (1) that ended before its extreme.
  const last = pivots(all.slice(origin.i, one.i + 1), swing).filter(x => x.t === against && x.i > 0).at(-1);
  const stage: BigStage = back > RETRACE[1] ? "deep" : turned && back >= RETRACE[0] ? "wave 3 possible" : "wave 2";
  return {
    ...base, stage, one: { ...one, label: "(1)" }, two: { ...two, label: stage === "wave 3 possible" ? "(2)" : "(2)?" }, insideOne, insideTwo, back,
    first: b != null && (b - price) * s > 0 && (one.p - b) * s > 0.01 * one.p ? b : null, confirm: one.p, warning: last && (last.p - two.p) * s < 0 ? last.p : null, targets: project(two.p, size),
  };
}
