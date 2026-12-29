import type { Bar } from "./indicators";
import type { Pivot } from "./elliott";
import { WEEKLY_ZONES, zonesFrom } from "./zones";

/** Smallest swing, as a share of price, that counts as a high or low for the summary card on daily bars. */
export const LEVEL_SWING = 0.06;
/** Support sits at least this many ATRs (one bar's normal movement) below the price. */
export const ROOM = 1;
/** The card's timeframes. swing: smallest swing. year: bars in a year. least: bars of history needed. room: ATRs between price and support, half on weekly and monthly bars, whose ATR is a large share of the price. space: ATRs between confirmation and the targets. */
export const LEVEL_FRAMES = {
  daily: { swing: LEVEL_SWING, year: 250, least: 60, room: ROOM, space: 1 },
  weekly: { swing: 0.12, year: 52, least: 30, room: 0.5, space: 1 },
  monthly: { swing: 0.2, year: 12, least: 24, room: 0.5, space: 0.5 },
} as const;
/**
 * Target 1 is the nearest past high above confirmation with room for normal movement (`space`, and at least 3%), target 2 the next one with the same room above target 1.
 * With no past high left, a target is projected: the gap between support and confirmation, added on.
 */
export function pastHighs(trigger: number, support: number, space: number, highs: number[]) {
  const next = (from: number) => { const past = highs.filter(x => x > Math.max(from * 1.03, from + space)); return past.length ? Math.min(...past) : null; };
  const one = next(trigger), t1 = one ?? trigger + (trigger - support), two = next(t1);
  return { targets: [t1, two ?? t1 + (trigger - support)] as [number, number], projected: [one == null, two == null] };
}
/**
 * The summary card's levels at bar i, from the swings known by then.
 * Confirmation is the nearest swing high above the price and the targets are the next past highs (pastHighs).
 * Support is the nearest swing low, or old high the price has broken above, with room for normal movement. `near` is a closer one that was passed over, and `major` is the next level below support by the same room and at least 3%: a band in which price turned two or more times goes before a nearer single turn, as in zoneLevels.
 */
export function cardLevels(B: Bar[], swings: Pivot[], atr: number, i = B.length - 1, room = ROOM, year: number = LEVEL_FRAMES.daily.year, space = room) {
  const price = B[i].c, P = swings.slice(-30), cap = Math.min(price * 0.995, price - room * atr);
  let low = Infinity, high = 0;
  for (let j = Math.max(0, i - year + 1); j <= i; j++) { low = Math.min(low, B[j].l); high = Math.max(high, B[j].h); }
  const under = P.map(p => p.p).filter(x => x < price * 0.995).sort((a, b) => b - a);
  const support = under.find(x => x < cap) ?? Math.min(low, price - room * atr), floor = Math.min(support * 0.97, support - room * atr);
  const lower = zonesFrom(P, atr / price, WEEKLY_ZONES).filter(z => z.hi < support).reverse().map(z => ({ p: z.touches[z.touches.length - 1].p, turns: z.touches.length })).filter(x => x.p < floor);
  const next = lower.find(x => x.turns > 1) ?? lower[0];
  const highs = P.filter(p => p.t === "H" && p.p > price * 1.005).map(p => p.p).sort((a, b) => a - b);
  const trigger = highs[0] ?? high;
  return { support, near: under[0] > support ? under[0] : null, major: next?.p ?? null, majorTurns: next?.turns ?? 0, trigger, ...pastHighs(trigger, support, space * atr, highs), stop: support * 0.995 };
}

/** turn: the price of the latest turn inside the band. turns: how many there were. */
type Band = { lo: number; hi: number; turn?: number; turns?: number };
/**
 * The card's levels taken from the support and resistance bands of the Patterns tab (a single turn is a band of one price), so the page shows one set of levels.
 * Confirmation is the top of the nearest band that reaches above the price, because a break needs a close beyond the whole band.
 * Support is the bottom of the nearest band with room for normal movement.
 * Targets are the next of `highs` (every swing high in the history) or band starts, whichever is nearer (pastHighs).
 * `major`, the second support, is the latest turn in the next band at least 3% lower. A band with two or more turns goes before a nearer single turn.
 * `single` (the single swing levels above) fills a side that has no band.
 */
export function zoneLevels(price: number, atr: number, bands: Band[], single: ReturnType<typeof cardLevels>, highs: number[], room = ROOM, space = room) {
  const cap = Math.min(price * 0.995, price - room * atr);
  const under = bands.filter(z => z.lo < price * 0.995).sort((a, b) => b.lo - a.lo), over = bands.filter(z => z.hi > price * 1.005).sort((a, b) => a.hi - b.hi);
  const base = under.find(z => z.lo < cap), roof = over[0];
  const support = base?.lo ?? single.support, trigger = roof?.hi ?? single.trigger;
  const near = under[0] && under[0].lo > support ? under[0].lo : null;
  const lower = base ? under.filter(z => z.hi < base.lo).map(z => ({ p: z.turn ?? z.hi, turns: z.turns ?? 1 })).filter(x => x.p < support * 0.97) : [];
  const next = lower.find(x => x.turns > 1) ?? lower[0], major = base ? next?.p ?? null : single.major, majorTurns = base ? next?.turns ?? 0 : single.majorTurns;
  return {
    support, near, major, majorTurns, trigger, ...pastHighs(trigger, support, space * atr, [...highs, ...bands.map(z => z.lo)]), stop: support * 0.995,
    supportBand: base ?? null, triggerBand: roof ?? null,
  };
}
