import { Bar } from "./indicators";
import { diagonalKind, triangleKind, TriangleKind, tripleThree, truncated } from "./forms";
import { Pivot, Point, pivots, valid, diagonal, RETRACE } from "./elliott";
// The largest count on the chart, read from price extremes instead of a fixed swing size:
// the move into the major high or low, wave (1) away from it, and wave (2) back towards it. Each leg is then split into smaller waves.
/** `form` says what kind of three it is. `inner` holds the a and b waves inside the last leg of a double three (W-X-Y). */
export type Form = "zigzag" | "regular flat" | "expanded flat" | "wxy" | "wxyxz" | "triangle" | "impulse" | "diagonal" | "expanding diagonal";
export type Legs = { kind: "five" | "three" | "none"; form?: Form; points: Point[]; inner?: Point[]; triangle?: TriangleKind };
/**
 * "turning": the major extreme is recent and no wave (1) stands out yet. "wave 1": the first leg is still running.
 * "wave 2": wave (2) is still moving. "wave 3 possible": price has turned from wave (2). "wave 3": the move has passed wave (1).
 * With `trend`, "wave 3" means that the largest move itself reads as waves (1) to (3), so far without a real pullback.
 * "deep": the pullback gave back more than a usual wave (2).
 * "wave 4": the largest move reads as waves (1) to (3) and the move since then as wave (4). "wave 5 possible": price has turned from wave (4).
 */
export type BigStage = "turning" | "wave 1" | "wave 2" | "wave 3 possible" | "wave 3" | "deep" | "wave 4" | "wave 5 possible";
export type Big = {
  stage: BigStage; /** True when the largest move itself is wave (1), because it splits into five waves. `prior` is then empty. */ trend: boolean; /** Direction of wave (1). */ dir: "up" | "down";
  /** The move that ended at the major extreme, split into waves. */ prior: Legs; priorPct: number;
  start: Point; origin: Point; one: Point | null; two: Point | null; three: Point | null; four: Point | null; insideOne: Legs; insideTwo: Legs; insideThree: Legs; insideFour: Legs;
  /** Share of wave (1) given back, or of wave (3) when wave (4) is the latest, 0 to 1. */ back: number;
  /** Levels in the order price would meet them. `first` is the b wave inside wave (2), if there is one. `hurdle` is the last swing against us that price has not passed. */
  first: number | null; hurdle: number | null; confirm: number | null; warning: number | null; invalid: number; targets: number[]; /** What the targets are measured by, starting from the end of the last pullback. */ by: "wave 1" | "wave 4"; /** Best price since wave (2). */ best: number;
  /** The last swing inside wave (3) against its direction. A close past it is the first sign that wave (3) has ended. */ turn: number | null;
  /** Other valid readings of the same swings, start point first. */ running: Point[] | null; truncated: Point[] | null;
};
/** Bars searched for the largest move. The weekly count reads every price there is: a fixed start would make a later wave look like wave (1). The daily count may start earlier, see `majorTurn`. */
export const BIG_WINDOW = { daily: 750, weekly: Infinity };
/** Bars in a year. A daily count starts at a 52-week low or high. */
export const YEAR = 250;
/**
 * The real start of the move from `start` to `end`. The first bars of the window are often in the middle of a move, and the count would then start later every day.
 * So a rise is followed back to the lowest low of the year before it, again and again, until there is none lower. A fall is followed back to the highest high.
 * It never goes back past a price beyond `end`, because the move would then not be the largest one.
 */
export function majorTurn(all: Bar[], start: Point, end: Point): Point {
  const s = end.p > start.p ? 1 : -1, low = (b: Bar) => (s === 1 ? b.l : -b.h), high = (b: Bar) => (s === 1 ? b.h : -b.l);
  let k = start.i;
  for (let from = k; ; from = k) {
    for (let j = from - 1; j >= Math.max(0, from - YEAR) && high(all[j]) <= end.p * s; j--) if (low(all[j]) < low(all[k])) k = j;
    if (k === from) return { ...start, i: k, p: low(all[k]) * s };
  }
}
/** Fewest bars needed for a reading. */
export const BIG_LEAST = { daily: 100, weekly: 40 };
const NONE: Legs = { kind: "none", points: [] };
const ABC = ["a", "b", "c"], FIVE = ["i", "ii", "iii", "iv", "v"], FINEST = 0.16;
/** Swing sizes to try, as shares of the leg, largest first. Close steps matter: some splits show up only in a narrow range. */
const ROUND = Array.from({ length: 77 }, (_, k) => 1.1 * 0.975 ** k).filter(x => x >= FINEST);
/**
 * Five waves that no single swing size shows, because the early waves are much larger or smaller than the late ones.
 * Each wave must end at the extreme of its own stretch. The split with the largest corrections wins.
 */
function nested(leg: Bar[], a: Point, b: Point, s: number, size: number, labels: string[]): Legs | null {
  const P = pivots(leg, size * FINEST).filter(x => x.i > 0 && x.i < leg.length - 1), top = s === 1 ? "H" : "L", v = (x: Pivot) => x.p * s;
  const end = (i: number, p: number, t: "H" | "L"): Pivot => ({ t, i, p, seen: i }), first = end(0, a.p, s === 1 ? "L" : "H"), last = end(leg.length - 1, b.p, top);
  let best: { q: Pivot[]; score: number } | null = null;
  const highs = P.filter(x => x.t === top), lows = P.filter(x => x.t !== top), low = (from: number, to: number) => lows.filter(x => x.i > from && x.i < to).reduce<Pivot | null>((m, x) => (!m || v(x) < v(m) ? x : m), null);
  for (const three of highs) {
    const four = low(three.i, last.i); if (!four || highs.some(x => x.i < four.i && v(x) > v(three))) continue;
    for (const one of highs) {
      const two = one.i < three.i ? low(one.i, three.i) : null; if (!two || highs.some(x => x.i < two.i && v(x) > v(one))) continue;
      const q = [first, one, two, three, four, last], back2 = (v(one) - v(two)) / (v(one) - v(first)), back4 = (v(three) - v(four)) / (v(three) - v(two));
      if (back2 < 0.236 || back4 < 0.236 || !valid(q, s)) continue;
      const score = Math.min(Math.abs(Math.log(one.p / two.p)), Math.abs(Math.log(three.p / four.p)));
      if (!best || score > best.score) best = { q, score };
    }
  }
  return best && { kind: "five", form: "impulse", points: best.q.slice(1).map((x, k) => ({ i: x.i + a.i, p: x.p, label: labels[k] })) };
}
/** A finished triangle in the move after `from`, at the largest swing size that shows one. */
function triangleAfter(all: Bar[], from: Point, swing: number): Legs | null {
  for (const part of [1, 0.8, 0.65, 0.5]) {
    const P = pivots(all.slice(from.i), swing * part).filter(x => x.i > 0).slice(0, 5); if (P.length < 5) continue;
    const s = P[0].p > from.p ? 1 : -1, kind = triangleKind([from.p, ...P.map(x => x.p)].map(x => x * s), s === 1);
    if (kind) return { kind: "three", form: "triangle", triangle: kind, points: P.map((x, k) => ({ i: x.i + from.i, p: x.p, label: "abcde"[k] })) };
  }
  return null;
}
/**
 * Usual ends of wave (5): 0.618, 1 and 1.618 times wave (1). When wave (1) is so small that none of them passes the end of wave (3),
 * the usual least size is used instead: 1.236 to 1.618 times wave (4). `s` is +1 for a rising count.
 */
export function wave5Targets(s: number, first: number, three: number, four: number): { targets: number[]; by: "wave 1" | "wave 4" } {
  const one = [0.618, 1, 1.618].map(k => four + s * k * first).filter(t => (t - three) * s > 0).slice(0, 2);
  return one.length ? { targets: one, by: "wave 1" } : { targets: [1.236, 1.618].map(k => four + k * (three - four)), by: "wave 4" };
}
/** Splits a leg into five waves if some swing size gives a valid five, otherwise into three. The ends are not included. */
export function split(B: Bar[], a: Point, b: Point, names = { five: FIVE, three: ABC, combo: ["w", "x", "y", "x2", "z"] }, lead = false): Legs {
  const none: Legs = { kind: "none", points: [] }; if (b.i - a.i < 5) return none;
  const s = b.p > a.p ? 1 : -1, leg = B.slice(a.i, b.i + 1), size = 1 - Math.min(a.p, b.p) / Math.max(a.p, b.p);
  const end = (x: Point, i: number, t: "H" | "L"): Pivot => ({ t, i, p: x.p, seen: i });
  let three: Legs | null = null, shallowFive: Legs | null = null, shallow: Legs | null = null, growing: Legs | null = null, triple: Legs | null = null;
  for (const part of ROUND) {
    const inner = pivots(leg, size * part).filter(x => x.i > 0 && x.i < leg.length - 1);
    const q = [end(a, 0, s === 1 ? "L" : "H"), ...inner, end(b, leg.length - 1, s === 1 ? "H" : "L")];
    if (!q.every((x, k) => !k || (x.t !== q[k - 1].t && x.i > q[k - 1].i))) continue;
    const at = (labels: string[]) => q.slice(1).map((x, k) => ({ i: x.i + a.i, p: x.p, label: labels[k] }));
    const back = q.length > 2 ? Math.abs(q[2].p - q[1].p) / Math.abs(q[1].p - q[0].p) : 0;
    if (q.length === 6 && back >= RETRACE[0] && (valid(q, s) || diagonal(q, s))) return { kind: "five", form: valid(q, s) ? "impulse" : "diagonal", points: at(names.five) };
    if (q.length === 6 && !growing && back >= 0.236 && diagonalKind(q.map(x => x.p * s), q.map(x => x.i)) === "expanding" && !lead) growing = { kind: "five", form: "expanding diagonal", points: at(names.five) };
    if (q.length === 6 && !triple && back >= 0.236 && tripleThree(q.map(x => x.p * s), q.map(x => x.i))) triple = { kind: "three", form: "wxyxz", points: at(names.combo) };
    if (q.length === 6 && !shallowFive && back >= 0.236 && valid(q, s)) shallowFive = { kind: "five", form: "impulse", points: at(names.five) };
    if (q.length === 4 && !three && back >= RETRACE[0]) three = { kind: "three", points: at(names.three) };
    if (q.length === 4 && !shallow && back >= 0.236) shallow = { kind: "three", points: at(names.three) };
  }
  // A second wave smaller than usual is accepted only when nothing better fits.
  if (!three && shallowFive) return shallowFive;
  three ??= shallow;
  if (!three) return nested(leg, a, b, s, size, names.five) ?? growing ?? triple ?? none;
  // Wave C has five parts. A last leg with only three parts makes the move a double three, W-X-Y.
  const last = split(B, three.points[1], three.points[2]);
  if (last.kind !== "three" || last.points.length !== 3) return { ...three, form: Math.abs(three.points[1].p - three.points[0].p) >= 0.9 * Math.abs(three.points[0].p - a.p) ? "regular flat" : "zigzag" };
  // Those three parts can also be waves iii, iv and v of a five that no single swing size shows.
  const joined = [a, three.points[0], three.points[1], ...last.points].map((p, k) => end(p, p.i, (k % 2 === 0) === (s === 1) ? "L" : "H"));
  if (valid(joined, s)) return { kind: "five", form: "impulse", points: joined.slice(1).map((x, k) => ({ i: x.i, p: x.p, label: names.five[k] })) };
  return { kind: "three", form: "wxy", points: three.points.map((p, k) => ({ ...p, label: names.combo[k] })), inner: last.points.slice(0, 2).map((p, k) => ({ ...p, label: `${names.combo[2]}:${ABC[k]}` })) };
}
/** Turning points taken from the larger chart, used in place of this chart's own extremes. `prior` is given when the end is not the extreme of its move. */
export type Anchor = { start: Point; origin: Point; prior?: Legs };
/** `swing` is the size of turn that ends a wave, such as 0.12. */
export function bigPicture(all: Bar[], swing: number, window: number, least = BIG_LEAST.daily, anchor?: Anchor): Big | null {
  const off = Math.max(0, all.length - window), n = all.length; if (n - off < least) return null;
  const extreme = (t: "H" | "L", from: number, to = n): Point => {
    let k = from; for (let i = from; i < to; i++) if (t === "H" ? all[i].h > all[k].h : all[i].l < all[k].l) k = i;
    return { i: k, p: t === "H" ? all[k].h : all[k].l, label: "" };
  };
  let top = extreme("H", off), low = extreme("L", off); if (top.i === low.i) return null;
  // A later move that gave back nearly all of the largest one is the more useful start, even if it stopped just short of the old extreme. It counts once price has turned from it.
  if (anchor) { const falls = anchor.origin.p < anchor.start.p; top = falls ? anchor.start : anchor.origin; low = falls ? anchor.origin : anchor.start; }
  else if (Math.max(top.i, low.i) < n - 2) {
    const falling = top.i > low.i, since = extreme(falling ? "L" : "H", Math.max(top.i, low.i) + 1);
    if (Math.abs(since.p - (falling ? top.p : low.p)) > RETRACE[1] * (top.p - low.p) && Math.abs(extreme(falling ? "H" : "L", since.i).p / since.p - 1) > swing) { if (falling) low = since; else top = since; }
  }
  if (!anchor && off > 0) { if (top.i < low.i) top = majorTurn(all, top, low); else low = majorTurn(all, low, top); }
  const up = low.i > top.i, s = up ? 1 : -1, with_ = up ? "H" as const : "L" as const, against = up ? "L" as const : "H" as const;
  const origin = up ? low : top, start = up ? top : low, price = all[n - 1].c;
  const prior = anchor?.prior ?? split(all, start, origin, { five: ["1", "2", "3", "4", "5"], three: ["A", "B", "C"], combo: ["W", "X", "Y", "X2", "Z"] });
  const swings = (from: number, to: number, t: "H" | "L") => pivots(all.slice(from, to + 1), swing).filter(x => x.t === t && x.i > 0).map(x => ({ ...x, i: x.i + from }));
  const leadLegs = (a: Point, b: Point) => split(all, a, b, undefined, true);
  // A largest move in five waves is itself wave (1), if the move since then looks like a wave (2).
  if (!anchor && prior.kind === "five" && prior.form !== "expanding diagonal" && origin.i < n - 2) {
    const two = extreme(with_, origin.i + 1), back = Math.abs(two.p - origin.p) / Math.abs(start.p - origin.p);
    if (back >= 0.236 && back <= RETRACE[1]) {
      const insideTwo = split(all, origin, two), turn = extreme(against, two.i), turned = two.i < n - 1 && Math.abs(turn.p / two.p - 1) > swing;
      const stage: BigStage = turned && back >= RETRACE[0] ? "wave 3 possible" : "wave 2", b = insideTwo.kind === "three" ? insideTwo.points[1].p : null, size = origin.p - start.p;
      return {
        stage, trend: true, dir: up ? "down" : "up", prior: { kind: "none", points: [] }, priorPct: 0, start: { ...start, label: "0" }, origin: { ...start, label: "0" },
        one: { ...origin, label: "(1)" }, two: { ...two, label: stage === "wave 3 possible" ? "(2)" : "(2)?" }, three: null, four: null, insideThree: NONE, insideFour: NONE, insideOne: { ...prior, points: prior.points.map((p, k) => ({ ...p, label: FIVE[k] })) }, insideTwo, back,
        first: b != null && (price - b) * s > 0 ? b : null, hurdle: swings(origin.i, two.i, against).filter(x => (price - x.p) * s > 0).at(-1)?.p ?? null,
        confirm: origin.p, warning: stage === "wave 3 possible" ? two.p : null, invalid: start.p, targets: [1, 1.618].map(k => two.p + k * size), by: "wave 1", best: turned ? turn.p : price, turn: null, running: null, truncated: null,
      };
    }
  }
  // Three legs with the third longer than the first can be waves (1) to (3), as long as the move since then stays out of wave (1).
  if (!anchor && prior.kind === "three" && origin.i < n - 2) {
    const [a, b] = prior.points, four = extreme(with_, origin.i + 1), first = Math.abs(a.p - start.p), third = Math.abs(origin.p - b.p), back = Math.abs(four.p - origin.p) / third;
    if (third > first && back >= 0.236 && back <= RETRACE[1] && (a.p - four.p) * s > 0) {
      const turn = extreme(against, four.i), turned = four.i < n - 1 && Math.abs(turn.p / four.p - 1) > swing, faded = turned && Math.abs(turn.p - price) / Math.abs(turn.p - four.p) >= RETRACE[0];
      const stage: BigStage = turned && !faded ? "wave 5 possible" : "wave 4", insideFour = triangleAfter(all, origin, swing) ?? split(all, origin, four), inner = insideFour.kind === "three" ? insideFour.points[1].p : null, level = faded ? turn.p : inner;
      return {
        stage, trend: true, dir: up ? "down" : "up", prior: NONE, priorPct: 0, start: { ...start, label: "0" }, origin: { ...start, label: "0" },
        one: { ...a, label: "(1)" }, two: { ...b, label: "(2)" }, three: { ...origin, label: "(3)" }, four: { ...four, label: stage === "wave 4" ? "(4)?" : "(4)" },
        insideOne: NONE, insideTwo: NONE, insideThree: split(all, b, origin), insideFour, back, first: level != null && (price - level) * s > 0 ? level : null, hurdle: null,
        confirm: origin.p, warning: four.p, invalid: a.p, ...wave5Targets(-s, first, origin.p, four.p), best: turned ? turn.p : price, turn: null, running: null, truncated: null,
      };
    }
  }
  // The same three legs with no real pullback yet: wave (3) is still running or has only just ended.
  // A-B-C would be a correction inside a larger move the other way, so the move must have passed every earlier price.
  // A first leg without a clear five (common on weekly bars, which hide small swings) is stated in the text, as it is once wave (4) begins.
  if (!anchor && prior.kind === "three" && prior.points.length === 3) {
    const [a, b] = prior.points, first = Math.abs(a.p - start.p), third = Math.abs(origin.p - b.p), r = Math.abs(a.p - b.p) / first, insideOne = leadLegs(start, a);
    const far = origin.i < n - 1 ? Math.abs(extreme(with_, origin.i + 1).p - origin.p) / third : 0, passed = all.slice(0, start.i).every(x => up ? x.l > origin.p : x.h < origin.p);
    if (third > first && r >= RETRACE[0] && r <= RETRACE[1] && far < 0.236 && passed) return {
      stage: "wave 3", trend: true, dir: up ? "down" : "up", prior: NONE, priorPct: 0, start: { ...start, label: "0" }, origin: { ...start, label: "0" },
      one: { ...a, label: "(1)" }, two: { ...b, label: "(2)" }, three: { ...origin, label: "(3)?" }, four: null, insideOne, insideTwo: split(all, a, b), insideThree: split(all, b, origin), insideFour: NONE, back: r,
      first: null, hurdle: null, confirm: a.p, warning: b.p, invalid: start.p, targets: [1, 1.618].map(k => b.p - s * k * first), by: "wave 1", best: origin.p, turn: swings(b.i, origin.i, with_).filter(x => (x.p - price) * s > 0).at(-1)?.p ?? null, running: null, truncated: null,
    };
  }
  const hurdle = swings(start.i, origin.i, with_).filter(x => (x.p - price) * s > 0).at(-1)?.p ?? null;
  /** Expanded flat: price passed the top of wave (1), then fell below the first pullback. The higher top is then the b wave of wave (2). */
  const flat = (one: Point, two: Point): { one: Point; inside: Legs } | null => {
    const a = swings(origin.i, one.i, against).at(-1), h = a && swings(origin.i, a.i, with_).at(-1); if (!a || !h) return null;
    const ratio = (one.p - a.p) / (h.p - a.p), r = (h.p - two.p) / (h.p - origin.p);
    if (!(ratio > 1 && ratio <= 1.618 && (a.p - two.p) * s > 0 && r >= RETRACE[0] && r <= RETRACE[1])) return null;
    return { one: { i: h.i, p: h.p, label: "" }, inside: { kind: "three", form: "expanded flat", points: [a, one, two].map((p, k) => ({ i: p.i, p: p.p, label: ABC[k] })) } };
  };
  const base = { trend: false, hurdle, dir: up ? "up" as const : "down" as const, prior, priorPct: origin.p / start.p - 1, start, origin: { ...origin, label: "0" }, one: null, two: null, three: null, four: null, insideThree: NONE, insideFour: NONE, insideOne: split(all, origin, origin), insideTwo: split(all, origin, origin), back: 0, first: null, turn: null, confirm: null, warning: null, invalid: origin.p, targets: [], by: "wave 1" as const, best: price, running: null, truncated: null };
  if (origin.i >= n - 2) return { ...base, stage: "turning" };
  const one = extreme(with_, origin.i + 1), size = (one.p - origin.p) * s;
  if (Math.abs(one.p / origin.p - 1) < 1.5 * swing) return { ...base, stage: "turning" };
  const project = (from: number, wave: number) => [1, 1.618].map(k => from + s * k * wave);
  const two = one.i < n - 1 ? extreme(against, one.i + 1) : null, back = two ? ((one.p - two.p) * s) / size : 0;
  const insideOne = leadLegs(origin, one);
  if (!two || back < 0.236) {
    // Near its extreme. A clear earlier pullback makes this wave (3) of a move that has already passed wave (1).
    const [a, b] = insideOne.kind === "three" ? insideOne.points : [], r = a && b ? ((a.p - b.p) * s) / ((a.p - origin.p) * s) : 0;
    if (a && b && r >= RETRACE[0] && r <= RETRACE[1]) {
      const legs = leadLegs(origin, a), f = legs.kind === "five" ? null : flat(a, b), top = f?.one ?? a, wave = (top.p - origin.p) * s;
      return {
        ...base, stage: "wave 3", one: { ...top, label: "(1)" }, two: { ...b, label: "(2)" }, three: { ...one, label: "(3)?" }, insideThree: split(all, b, one), turn: swings(b.i, one.i, against).filter(x => (price - x.p) * s > 0).at(-1)?.p ?? null, insideOne: f ? leadLegs(origin, top) : legs, insideTwo: f?.inside ?? split(all, a, b),
        back: ((top.p - b.p) * s) / wave, confirm: top.p, warning: b.p, targets: project(b.p, wave), best: one.p,
      };
    }
    return { ...base, stage: "wave 1", one: { ...one, label: "(1)?" }, insideOne, back };
  }
  const f = insideOne.kind === "five" ? null : flat(one, two);
  const insideTwo = f?.inside ?? split(all, one, two), turned = Math.abs(all.slice(two.i).reduce((x, b) => up ? Math.max(x, b.h) : Math.min(x, b.l), two.p) / two.p - 1) > swing;
  const b = insideTwo.kind === "three" ? insideTwo.points[1].p : null;
  // The same swings can allow two rarer readings. They are reported beside the count and do not replace it.
  const short = (() => {
    const a = swings(origin.i, one.i, against).at(-1), h = a && swings(origin.i, a.i, with_).at(-1); if (f || insideOne.kind === "five" || !a || !h) return null;
    const ratio = (one.p - a.p) / (h.p - a.p), r = (h.p - two.p) / (h.p - origin.p), c = (one.p - two.p) / (one.p - a.p);
    return ratio > 1 && ratio <= 1.618 && (two.p - a.p) * s >= 0 && c >= 0.618 && r >= 0.236 && r <= RETRACE[1] ? [h, a, one, two].map((p, k) => ({ i: p.i, p: p.p, label: ["(1)", ...ABC][k] })) : null;
  })();
  const cut = (() => {
    if (insideOne.kind !== "three" || insideOne.points.length !== 3) return null;
    const four = swings(one.i, two.i, against)[0], five = four && swings(four.i, two.i, with_)[0]; if (!four || !five || (two.p - four.p) * s >= 0) return null;
    const [i, ii] = insideOne.points, q = [origin, i, ii, one, four, five];
    return truncated(q.map(x => x.p * s)) && split(all, ii, one).kind === "five" ? q.map((p, k) => ({ i: p.i, p: p.p, label: ["0", ...FIVE][k] })) : null;
  })();
  // The last swing inside wave (1) that ended before its extreme.
  const last = pivots(all.slice(origin.i, one.i + 1), swing).filter(x => x.t === against && x.i > 0).at(-1);
  const stage: BigStage = f ? (turned ? "wave 3 possible" : "wave 2") : back > RETRACE[1] ? "deep" : turned && back >= RETRACE[0] ? "wave 3 possible" : "wave 2";
  return {
    ...base, running: short, truncated: cut, stage, one: { ...(f?.one ?? one), label: "(1)" }, two: { ...two, label: stage === "wave 3 possible" ? "(2)" : "(2)?" }, insideOne: f ? leadLegs(origin, f.one) : insideOne, insideTwo, back: f ? ((f.one.p - two.p) * s) / ((f.one.p - origin.p) * s) : back,
    first: b != null && (b - price) * s > 0 && (one.p - b) * s > 0.01 * one.p ? b : null, confirm: one.p, warning: last && (last.p - two.p) * s < 0 ? last.p : null, targets: project(two.p, f ? (f.one.p - origin.p) * s : size),
  };
}
