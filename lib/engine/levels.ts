import { type Bar, atrSeries } from "./indicators";
import { pivots, type Pivot } from "./elliott";
import { DAILY_ZONES, WEEKLY_ZONES, listed, zonesFrom } from "./zones";

/** Smallest swing, as a share of price, that counts as a high or low for the summary card on daily bars. */
export const LEVEL_SWING = 0.06;
/** The card's timeframes. swing: smallest swing. year: bars in a year. least: bars of history needed. space: ATRs (one bar's normal movement) between confirmation and the targets, half on monthly bars, whose ATR is a large share of the price. */
export const LEVEL_FRAMES = {
  daily: { swing: LEVEL_SWING, year: 250, least: 60, space: 1, zones: DAILY_ZONES },
  weekly: { swing: 0.12, year: 52, least: 30, space: 1, zones: WEEKLY_ZONES },
  monthly: { swing: 0.2, year: 12, least: 24, space: 0.5, zones: null },
} as const;
export type LevelFrame = keyof typeof LEVEL_FRAMES;
/**
 * Target 1 is the nearest past high above confirmation with room for normal movement (`space`, and at least 3%), target 2 the next one with the same room above target 1.
 * With no past high left, a target is projected: the gap between support and confirmation, added on.
 */
export function pastHighs(trigger: number, support: number, space: number, highs: number[]) {
  const next = (from: number) => { const past = highs.filter(x => x > Math.max(from * 1.03, from + space)); return past.length ? Math.min(...past) : null; };
  const one = next(trigger), t1 = one ?? trigger + (trigger - support), two = next(t1);
  return { targets: [t1, two ?? t1 + (trigger - support)] as [number, number], projected: [one == null, two == null] };
}
/** A level: a zone, or a single swing when lo equals hi. touches: its turns, oldest first. */
export type Level = { lo: number; hi: number; touches: Pivot[] };
const alone = (p: Pivot): Level => ({ lo: p.p, hi: p.p, touches: [p] });
/** The nearest level that `price` is not below. A level goes only when price is below it, however close price is. */
export const levelUnder = (levels: Level[], price: number) => levels.reduce<Level | null>((a, z) => (z.lo <= price && (!a || z.lo > a.lo) ? z : a), null);
/**
 * Support stays where it is until a bar closes below it, by the owner's rule of 29 Dec 2026. It moves up once price has closed above a nearer level.
 * Without this, zones redrawn from day to day would move support although nothing was broken.
 */
export function holdSupport(held: Level | null, levels: Level[], close: number): Level | null {
  const next = levelUnder(levels, close);
  if (!held || close < held.lo || (next && next.lo > held.lo)) return next;
  const same = levels.find(z => z.lo <= held.hi && z.hi >= held.lo);
  return same ? { ...held, touches: same.touches } : held;
}
/**
 * The levels of the card after one finished bar.
 * Support is `held`, or `floor` if the history holds no level below the price. Confirmation is the top of the nearest level that reaches above the close, because a break needs a close beyond all of it, or `roof` if there is none.
 * `major`, the second support, is the latest turn in the next level at least 3% lower (and `apart` lower): one with two or more turns goes before a nearer single turn.
 * Targets are the next of `highs` or level starts (pastHighs). The stop is just under support, or one normal movement under confirmation when support is closer than that.
 */
export function cardLevels(close: number, space: number, held: Level | null, over: Level[], below: Level[], highs: number[], floor: number, roof: number, apart = 0) {
  const support = held?.lo ?? floor, top = over.reduce<Level | null>((a, z) => (z.hi > close && (!a || z.hi < a.hi) ? z : a), null), trigger = top?.hi ?? roof;
  const lower = below.filter(z => z.hi < support).map(z => ({ p: z.touches[z.touches.length - 1].p, turns: z.touches.length })).filter(x => x.p < Math.min(support * 0.97, support - apart)).sort((a, b) => b.p - a.p);
  const next = lower.find(x => x.turns > 1) ?? lower[0];
  return {
    support, major: next?.p ?? null, majorTurns: next?.turns ?? 0, trigger, ...pastHighs(trigger, support, space, highs),
    stop: Math.min(support * 0.995, trigger - space), supportLevel: held, triggerLevel: top,
  };
}
/**
 * The card's levels after each bar of B, oldest first. B must hold finished bars only, because only a close can break a level.
 * Daily and weekly use the zones of the Patterns tab, with single swings on a side that has none. Monthly has no zones: every swing low or old high counts, and they are grouped only for the major support.
 * `later(day)` gives the levels after a daily close inside the next, unfinished week or month. A day's close below support is enough to move it down (`lost` is the level given up), or support could sit above the price for weeks.
 * Confirmation waits for the week or month to close above it.
 */
export function* levelHistory(B: Bar[], tf: LevelFrame, swing: number = LEVEL_FRAMES[tf].swing) {
  const { year, least, space, zones } = LEVEL_FRAMES[tf], P = pivots(B, swing), Z = zones ? pivots(B, zones.swing) : [], atr = atrSeries(B); let p = 0, z = 0, held: Level | null = null;
  for (let i = 0; i < B.length; i++) {
    while (p < P.length && P[p].seen <= i) p++;
    while (z < Z.length && Z[z].seen <= i) z++;
    if (i < least - 1) continue;
    const close = B[i].c, share = atr[i] / close, room = space * atr[i], turns = P.slice(Math.max(0, p - 30), p), singles = turns.map(alone), peaks = turns.filter(x => x.t === "H").map(alone);
    const at = (c: number) => (zones ? listed(zonesFrom(Z.slice(0, z).filter(x => x.i > i - zones.window), share, zones), c) : []), under = (bands: Level[], c: number) => (levelUnder(bands, c) ? bands : singles);
    let low = Infinity, high = 0; for (let j = Math.max(0, i - year + 1); j <= i; j++) { low = Math.min(low, B[j].l); high = Math.max(high, B[j].h); }
    const card = (support: Level | null, bands: Level[], c: number) => {
      const highs = zones ? [...Z.slice(0, z).filter(x => x.t === "H").map(x => x.p), ...bands.map(b => b.lo)] : peaks.map(x => x.lo);
      return { i, atr: atr[i], levels: under(bands, c), ...cardLevels(c, room, support, bands.some(b => b.hi > c) ? bands : peaks, bands.length ? bands : zonesFrom(turns, share, WEEKLY_ZONES), highs, Math.min(low, c - room), high, zones ? 0 : room) };
    };
    const bands = at(close), kept: Level | null = holdSupport(held, under(bands, close), close); held = kept;
    const later = (day: number) => {
      const ref = Math.min(day, close), now = at(ref), gone = kept != null && day < kept.lo;
      return { ...card(gone ? levelUnder(under(now, ref), ref) : kept, now, ref), lost: gone ? kept.lo : null };
    };
    yield { ...card(kept, bands, close), later };
  }
}
/** The levels after the last bar of B and the latest finished day, or null when the history is too short. */
export function levelsNow(B: Bar[], tf: LevelFrame, day: number) { let last = null; for (const x of levelHistory(B, tf)) last = x; return last && last.later(day); }
