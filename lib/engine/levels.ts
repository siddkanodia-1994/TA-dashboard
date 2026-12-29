import type { Bar } from "./indicators";
import type { Pivot } from "./elliott";

/** Smallest swing, as a share of price, that counts as a high or low for the summary card on daily bars. */
export const LEVEL_SWING = 0.06;
/** Support sits at least this many ATRs (one bar's normal movement) below the price. */
export const ROOM = 1;
/** The card's timeframes. swing: smallest swing. year: bars in a year. least: bars of history needed. room: ATRs between price and support, half on monthly bars, whose ATR is often a fifth of the price. */
export const LEVEL_FRAMES = {
  daily: { swing: LEVEL_SWING, year: 250, least: 60, room: ROOM },
  weekly: { swing: 0.12, year: 52, least: 30, room: ROOM },
  monthly: { swing: 0.2, year: 12, least: 24, room: 0.5 },
} as const;
/**
 * The summary card's levels at bar i, from the swings known by then.
 * Confirmation is the nearest swing high above the price and the targets are the next ones up, each 3% apart.
 * Support is the latest swing low with room for normal movement. `near` is a closer low that was passed over, and `major` is the nearest swing low below support by the same room and at least 3%.
 */
export function cardLevels(B: Bar[], swings: Pivot[], atr: number, i = B.length - 1, room = ROOM, year: number = LEVEL_FRAMES.daily.year) {
  const price = B[i].c, P = swings.slice(-30), cap = Math.min(price * 0.995, price - room * atr);
  let low = Infinity, high = 0;
  for (let j = Math.max(0, i - year + 1); j <= i; j++) { low = Math.min(low, B[j].l); high = Math.max(high, B[j].h); }
  const lows = P.filter(p => p.t === "L"), latest = lows.findLast(p => p.p < price * 0.995)?.p;
  const support = lows.findLast(p => p.p < cap)?.p ?? Math.min(low, price - room * atr);
  const major = lows.map(p => p.p).filter(x => x < Math.min(support * 0.97, support - room * atr)).sort((a, b) => b - a)[0] ?? null;
  const highs = P.filter(p => p.t === "H" && p.p > price * 1.005).map(p => p.p).sort((a, b) => a - b);
  const trigger = highs[0] ?? high, further = highs.filter(x => x > trigger * 1.03);
  const t1 = further[0] ?? trigger + (trigger - support);
  const t2 = further.find(x => x > t1 * 1.03) ?? t1 + (trigger - support);
  return { support, near: latest != null && latest > support ? latest : null, major, trigger, targets: [t1, t2] as [number, number], stop: support * 0.995 };
}

/** turn: the price of the latest turn inside the band. turns: how many there were. */
type Band = { lo: number; hi: number; turn?: number; turns?: number };
/**
 * The card's levels taken from the support and resistance bands of the Patterns tab (a single turn is a band of one price), so the page shows one set of levels.
 * Confirmation is the top of the nearest band that reaches above the price, because a break needs a close beyond the whole band.
 * Support is the bottom of the nearest band with room for normal movement. Targets are where the next bands start, each 3% apart.
 * With no band left, `highs` (every swing high known on this timeframe) gives the next past high. Only above all of them is a target projected.
 * `major`, the second support, is the latest turn in the next band at least 3% lower. A band with two or more turns goes before a nearer single turn.
 * `single` (the single swing levels above) fills a side that has no band.
 */
export function zoneLevels(price: number, atr: number, bands: Band[], single: ReturnType<typeof cardLevels>, highs: number[], room = ROOM) {
  const cap = Math.min(price * 0.995, price - room * atr);
  const under = bands.filter(z => z.lo < price * 0.995).sort((a, b) => b.lo - a.lo), over = bands.filter(z => z.hi > price * 1.005).sort((a, b) => a.hi - b.hi);
  const base = under.find(z => z.lo < cap), roof = over[0];
  const support = base?.lo ?? single.support, trigger = roof?.hi ?? single.trigger;
  const near = under[0] && under[0].lo > support ? under[0].lo : null;
  const lower = base ? under.filter(z => z.hi < base.lo).map(z => ({ p: z.turn ?? z.hi, zone: (z.turns ?? 1) > 1 })).filter(x => x.p < support * 0.97) : [];
  const major = base ? (lower.find(x => x.zone) ?? lower[0])?.p ?? null : single.major;
  const after = (from: number): Band | undefined => {
    const band = bands.filter(z => z.lo > from).sort((a, b) => a.lo - b.lo)[0]; if (band) return band;
    const past = highs.filter(x => x > from); return past.length ? { lo: Math.min(...past), hi: Math.min(...past) } : undefined;
  };
  const one = after(trigger * 1.03), t1 = one?.lo ?? trigger + (trigger - support), two = after(Math.max(t1 * 1.03, one?.hi ?? 0)), t2 = two?.lo ?? t1 + (trigger - support);
  return {
    support, near, major, trigger, targets: [t1, t2] as [number, number], stop: support * 0.995,
    projected: [!one, !two], supportBand: base ?? null, triggerBand: roof ?? null,
  };
}
