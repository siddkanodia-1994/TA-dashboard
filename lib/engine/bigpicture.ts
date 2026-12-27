import { Bar } from "./indicators";
import { Pivot, Point, pivots, valid, diagonal, RETRACE } from "./elliott";
// The largest count on the chart, read from price extremes instead of a fixed swing size:
// the move into the major high or low, wave (1) away from it, and wave (2) back towards it. Each leg is then split into smaller waves.
/** `form` says what kind of three it is. `inner` holds the a and b waves inside the last leg of a double three (W-X-Y). */
export type Legs = { kind: "five" | "three" | "none"; form?: "abc" | "wxy" | "flat"; points: Point[]; inner?: Point[] };
/**
 * "turning": the major extreme is recent and no wave (1) stands out yet. "wave 1": the first leg is still running.
 * "wave 2": wave (2) is still moving. "wave 3 possible": price has turned from wave (2). "wave 3": the move has passed wave (1).
 * "deep": the pullback gave back more than a usual wave (2).
 */
export type BigStage = "turning" | "wave 1" | "wave 2" | "wave 3 possible" | "wave 3" | "deep";
export type Big = {
  stage: BigStage; /** True when the largest move itself is wave (1), because it splits into five waves. `prior` is then empty. */ trend: boolean; /** Direction of wave (1). */ dir: "up" | "down";
  /** The move that ended at the major extreme, split into waves. */ prior: Legs; priorPct: number;
  start: Point; origin: Point; one: Point | null; two: Point | null; three: Point | null; insideOne: Legs; insideTwo: Legs;
  /** Share of wave (1) given back, 0 to 1. */ back: number;
  /** Levels in the order price would meet them. `first` is the b wave inside wave (2), if there is one. `hurdle` is the last swing against us that price has not passed. */
  first: number | null; hurdle: number | null; confirm: number | null; warning: number | null; invalid: number; targets: number[]; /** Best price since wave (2). */ best: number;
};
export const BIG_WINDOW = { daily: 750, weekly: 520 };
const ABC = ["a", "b", "c"], FIVE = ["i", "ii", "iii", "iv", "v"], FINEST = 0.16;
/** Swing sizes to try, as shares of the leg, largest first. Close steps matter: some splits show up only in a narrow range. */
const ROUND = Array.from({ length: 77 }, (_, k) => 1.1 * 0.975 ** k).filter(x => x >= FINEST);
/** Splits a leg into five waves if some swing size gives a valid five, otherwise into three. The ends are not included. */
function split(B: Bar[], a: Point, b: Point, names = { five: FIVE, three: ABC, combo: ["w", "x", "y"] }): Legs {
  const none: Legs = { kind: "none", points: [] }; if (b.i - a.i < 5) return none;
  const s = b.p > a.p ? 1 : -1, leg = B.slice(a.i, b.i + 1), size = 1 - Math.min(a.p, b.p) / Math.max(a.p, b.p);
  const end = (x: Point, i: number, t: "H" | "L"): Pivot => ({ t, i, p: x.p, seen: i });
  let three: Legs | null = null, shallow: Legs | null = null;
  for (const part of ROUND) {
    const inner = pivots(leg, size * part).filter(x => x.i > 0 && x.i < leg.length - 1);
    const q = [end(a, 0, s === 1 ? "L" : "H"), ...inner, end(b, leg.length - 1, s === 1 ? "H" : "L")];
    if (!q.every((x, k) => !k || (x.t !== q[k - 1].t && x.i > q[k - 1].i))) continue;
    const at = (labels: string[]) => q.slice(1).map((x, k) => ({ i: x.i + a.i, p: x.p, label: labels[k] }));
    const back = q.length > 2 ? Math.abs(q[2].p - q[1].p) / Math.abs(q[1].p - q[0].p) : 0;
    if (q.length === 6 && back >= RETRACE[0] && (valid(q, s) || diagonal(q, s))) return { kind: "five", points: at(names.five) };
    if (q.length === 4 && !three && back >= RETRACE[0]) three = { kind: "three", points: at(names.three) };
    if (q.length === 4 && !shallow && back >= 0.236) shallow = { kind: "three", points: at(names.three) };
  }
  // A middle wave smaller than usual is accepted only when nothing better fits.
  three ??= shallow; if (!three) return none;
  // Wave C has five parts. A last leg with only three parts makes the move a double three, W-X-Y.
  const last = split(B, three.points[1], three.points[2]);
  if (last.kind !== "three") return { ...three, form: "abc" };
  return { kind: "three", form: "wxy", points: three.points.map((p, k) => ({ ...p, label: names.combo[k] })), inner: last.points.slice(0, 2).map((p, k) => ({ ...p, label: `${names.combo[2]}:${ABC[k]}` })) };
}
/** `swing` is the size of turn that ends a wave, such as 0.12. */
export function bigPicture(all: Bar[], swing: number, window: number): Big | null {
  const off = Math.max(0, all.length - window), n = all.length; if (n - off < 100) return null;
  const extreme = (t: "H" | "L", from: number, to = n): Point => {
    let k = from; for (let i = from; i < to; i++) if (t === "H" ? all[i].h > all[k].h : all[i].l < all[k].l) k = i;
    return { i: k, p: t === "H" ? all[k].h : all[k].l, label: "" };
  };
  let top = extreme("H", off), low = extreme("L", off); if (top.i === low.i) return null;
  // A later move that gave back nearly all of the largest one is the more useful start, even if it stopped just short of the old extreme. It counts once price has turned from it.
  if (Math.max(top.i, low.i) < n - 2) {
    const falling = top.i > low.i, since = extreme(falling ? "L" : "H", Math.max(top.i, low.i) + 1);
    if (Math.abs(since.p - (falling ? top.p : low.p)) > RETRACE[1] * (top.p - low.p) && Math.abs(extreme(falling ? "H" : "L", since.i).p / since.p - 1) > swing) { if (falling) low = since; else top = since; }
  }
  const up = low.i > top.i, s = up ? 1 : -1, with_ = up ? "H" as const : "L" as const, against = up ? "L" as const : "H" as const;
  const origin = up ? low : top, start = up ? top : low, price = all[n - 1].c;
  const prior = split(all, start, origin, { five: ["1", "2", "3", "4", "5"], three: ["A", "B", "C"], combo: ["W", "X", "Y"] });
  const swings = (from: number, to: number, t: "H" | "L") => pivots(all.slice(from, to + 1), swing).filter(x => x.t === t && x.i > 0).map(x => ({ ...x, i: x.i + from }));
  // A largest move in five waves is itself wave (1), if the move since then looks like a wave (2).
  if (prior.kind === "five" && origin.i < n - 2) {
    const two = extreme(with_, origin.i + 1), back = Math.abs(two.p - origin.p) / Math.abs(start.p - origin.p);
    if (back >= 0.236 && back <= RETRACE[1]) {
      const insideTwo = split(all, origin, two), turn = extreme(against, two.i), turned = two.i < n - 1 && Math.abs(turn.p / two.p - 1) > swing;
      const stage: BigStage = turned && back >= RETRACE[0] ? "wave 3 possible" : "wave 2", b = insideTwo.kind === "three" ? insideTwo.points[1].p : null, size = origin.p - start.p;
      return {
        stage, trend: true, dir: up ? "down" : "up", prior: { kind: "none", points: [] }, priorPct: 0, start: { ...start, label: "0" }, origin: { ...start, label: "0" },
        one: { ...origin, label: "(1)" }, two: { ...two, label: stage === "wave 3 possible" ? "(2)" : "(2)?" }, three: null, insideOne: { ...prior, points: prior.points.map((p, k) => ({ ...p, label: FIVE[k] })) }, insideTwo, back,
        first: b != null && (price - b) * s > 0 ? b : null, hurdle: swings(origin.i, two.i, against).filter(x => (price - x.p) * s > 0).at(-1)?.p ?? null,
        confirm: origin.p, warning: stage === "wave 3 possible" ? two.p : null, invalid: start.p, targets: [1, 1.618].map(k => two.p + k * size), best: turned ? turn.p : price,
      };
    }
  }
  const hurdle = swings(start.i, origin.i, with_).filter(x => (x.p - price) * s > 0).at(-1)?.p ?? null;
  /** Expanded flat: price passed the top of wave (1), then fell below the first pullback. The higher top is then the b wave of wave (2). */
  const flat = (one: Point, two: Point): { one: Point; inside: Legs } | null => {
    const a = swings(origin.i, one.i, against).at(-1), h = a && swings(origin.i, a.i, with_).at(-1); if (!a || !h) return null;
    const ratio = (one.p - a.p) / (h.p - a.p), r = (h.p - two.p) / (h.p - origin.p);
    if (!(ratio > 1 && ratio <= 1.618 && (a.p - two.p) * s > 0 && r >= RETRACE[0] && r <= RETRACE[1])) return null;
    return { one: { i: h.i, p: h.p, label: "" }, inside: { kind: "three", form: "flat", points: [a, one, two].map((p, k) => ({ i: p.i, p: p.p, label: ABC[k] })) } };
  };
  const base = { trend: false, hurdle, dir: up ? "up" as const : "down" as const, prior, priorPct: origin.p / start.p - 1, start, origin: { ...origin, label: "0" }, one: null, two: null, three: null, insideOne: split(all, origin, origin), insideTwo: split(all, origin, origin), back: 0, first: null, confirm: null, warning: null, invalid: origin.p, targets: [], best: price };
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
      const legs = split(all, origin, a), f = legs.kind === "five" ? null : flat(a, b), top = f?.one ?? a, wave = (top.p - origin.p) * s;
      return {
        ...base, stage: "wave 3", one: { ...top, label: "(1)" }, two: { ...b, label: "(2)" }, three: { ...one, label: "(3)?" }, insideOne: f ? split(all, origin, top) : legs, insideTwo: f?.inside ?? split(all, a, b),
        back: ((top.p - b.p) * s) / wave, confirm: top.p, warning: b.p, targets: project(b.p, wave), best: one.p,
      };
    }
    return { ...base, stage: "wave 1", one: { ...one, label: "(1)?" }, insideOne, back };
  }
  const f = insideOne.kind === "five" ? null : flat(one, two);
  const insideTwo = f?.inside ?? split(all, one, two), turned = Math.abs(all.slice(two.i).reduce((x, b) => up ? Math.max(x, b.h) : Math.min(x, b.l), two.p) / two.p - 1) > swing;
  const b = insideTwo.kind === "three" ? insideTwo.points[1].p : null;
  // The last swing inside wave (1) that ended before its extreme.
  const last = pivots(all.slice(origin.i, one.i + 1), swing).filter(x => x.t === against && x.i > 0).at(-1);
  const stage: BigStage = f ? (turned ? "wave 3 possible" : "wave 2") : back > RETRACE[1] ? "deep" : turned && back >= RETRACE[0] ? "wave 3 possible" : "wave 2";
  return {
    ...base, stage, one: { ...(f?.one ?? one), label: "(1)" }, two: { ...two, label: stage === "wave 3 possible" ? "(2)" : "(2)?" }, insideOne: f ? split(all, origin, f.one) : insideOne, insideTwo, back: f ? ((f.one.p - two.p) * s) / ((f.one.p - origin.p) * s) : back,
    first: b != null && (b - price) * s > 0 && (one.p - b) * s > 0.01 * one.p ? b : null, confirm: one.p, warning: last && (last.p - two.p) * s < 0 ? last.p : null, targets: project(two.p, f ? (f.one.p - origin.p) * s : size),
  };
}
