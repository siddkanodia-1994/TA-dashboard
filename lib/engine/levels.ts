import { type Bar, atrSeries } from "./indicators";
import { pivots, type Pivot } from "./elliott";
import { supports, type SupportZone } from "./support";
import { DAILY_ZONES, WEEKLY_ZONES, listed, zonesFrom } from "./zones";

/** Smallest swing, as a share of price, that counts as a high or low for the summary card on daily bars. */
export const LEVEL_SWING = 0.06;
/** The card's timeframes. swing: smallest swing. year: bars in a year. least: bars of history needed. room: ATRs (one bar's normal movement) from confirmation to the stop at least, half on monthly bars, whose ATR is a large share of the price. highs: smallest swing whose high is a confirmation level or target. At the 20% of monthly support, highs that are plain on the chart were missed. same: highs closer than this share of price are one level. */
export const LEVEL_FRAMES = {
  daily: { swing: LEVEL_SWING, year: 250, least: 60, room: 1, zones: DAILY_ZONES, highs: DAILY_ZONES.swing, same: 0.03 },
  weekly: { swing: 0.12, year: 52, least: 30, room: 1, zones: WEEKLY_ZONES, highs: WEEKLY_ZONES.swing, same: 0.04 },
  monthly: { swing: 0.2, year: 12, least: 24, room: 0.5, zones: null, highs: 0.1, same: 0.04 },
} as const;
export type LevelFrame = keyof typeof LEVEL_FRAMES;
/**
 * Target 1 is the nearest past high above confirmation, target 2 the next one above target 1. Highs less than `same` apart (a share of price) are one level. Keep it small: with a whole ATR here, plain highs were skipped on 38% of weekly and 71% of monthly cards.
 * With no past high left, a target is projected from `depth`, the last fall from the top: 62% and 100% of it added on, as for the chart patterns.
 */
export function pastHighs(trigger: number, same: number, depth: number, highs: number[]) {
  const apart = 1 + same, next = (from: number) => { const past = highs.filter(x => x > from * apart); return past.length ? Math.min(...past) : null; };
  const one = next(trigger), t1 = one ?? Math.max(trigger + 0.62 * depth, trigger * apart), two = next(t1);
  return { targets: [t1, two ?? Math.max(one == null ? trigger + depth : t1 + 0.62 * depth, t1 * apart)] as [number, number], projected: [one == null, two == null] };
}
/** The fall from the highest swing high to the lowest price since, or the last finished fall when price is near its top and that is under `least` of the top. */
export function lastFall(B: Bar[], i: number, swings: Pivot[], least: number) {
  const highs = swings.filter(x => x.t === "H"); if (!highs.length) return 0;
  const top = highs.reduce((a, x) => (x.p >= a.p ? x : a)); let low = top.p; for (let j = top.i + 1; j <= i; j++) low = Math.min(low, B[j].l);
  if (top.p - low >= least * top.p) return top.p - low;
  const k = swings.findLastIndex((x, n) => x.t === "L" && n > 0 && swings[n - 1].t === "H"); return k > 0 ? swings[k - 1].p - swings[k].p : top.p - low;
}
/** A level: a zone, or a single swing when lo equals hi. touches: its turns, oldest first. */
export type Level = { lo: number; hi: number; touches: Pivot[] };
const alone = (p: Pivot): Level => ({ lo: p.p, hi: p.p, touches: [p] });
/**
 * Adds the nearest swing low below the price and the nearest swing high above it when `levels` passes over them.
 * Zones leave out swings close to a fuller zone, to keep the Patterns chart clear. On the card that skipped a nearer low or high on about 3 in 10 stocks.
 */
export function withNearest(levels: Level[], swings: Pivot[], price: number): Level[] {
  const under = levelUnder(levels, price)?.hi ?? 0, over = levels.reduce<Level | null>((a, z) => (z.hi > price && (!a || z.hi < a.hi) ? z : a), null)?.lo ?? Infinity;
  const low = swings.filter(x => x.t === "L" && x.p < price && x.p > under).sort((a, b) => b.p - a.p)[0], high = swings.filter(x => x.t === "H" && x.p > price * 1.005 && x.p < over).sort((a, b) => a.p - b.p)[0];
  return [...levels, ...[low, high].filter(Boolean).map(alone)];
}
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
 * Targets are the next of `highs` (pastHighs). The stop is just under support, or one normal movement under confirmation when support is closer than that.
 */
export function cardLevels(close: number, room: number, same: number, depth: number, held: Level | null, over: Level[], below: Level[], highs: number[], floor: number, roof: number, apart = 0) {
  const support = held?.lo ?? floor, top = over.reduce<Level | null>((a, z) => (z.hi > close && (!a || z.hi < a.hi) ? z : a), null), trigger = top?.hi ?? roof;
  const lower = below.filter(z => z.hi < support).map(z => ({ p: z.touches[z.touches.length - 1].p, turns: z.touches.length })).filter(x => x.p < Math.min(support * 0.97, support - apart)).sort((a, b) => b.p - a.p);
  const next = lower.find(x => x.turns > 1) ?? lower[0];
  return {
    support, major: next?.p ?? null, majorTurns: next?.turns ?? 0, trigger, ...pastHighs(trigger, same, depth, highs),
    stop: Math.min(support * 0.995, trigger - room), supportLevel: held, triggerLevel: top,
  };
}
/**
 * The card's levels after each bar of B, oldest first. B must hold finished bars only, because only a close can break a level.
 * Daily support and major support come from support.ts, by the owner's choice of 29 Dec 2026, and the card shows the bottom of each zone.
 * Weekly support, and confirmation on daily and weekly, use the zones of the Patterns tab and any nearer single swing (withNearest). A side that has none uses the swings of all ten years, and support then the smaller ones. Monthly has no zones: every swing low or old high counts, and they are grouped only for the major support.
 * `weeks`, the finished weekly bars, add their swing highs to the targets of the monthly view, where a month can hide them.
 * `later(day)` gives the levels after a daily close inside the next, unfinished week or month. A day's close below support is enough to move it down (`lost` is the level given up), or support could sit above the price for weeks.
 * Confirmation waits for the week or month to close above it.
 */
export function* levelHistory(B: Bar[], tf: LevelFrame, swing: number = LEVEL_FRAMES[tf].swing, weeks: Bar[] = []) {
  const own = tf === "daily" ? supports(B) : null, asLevel = (x: SupportZone): Level => ({ lo: x.lo, hi: x.hi, touches: x.swings.map(q => ({ t: q.side === "high" ? "H" : "L", i: q.i, p: q.p, seen: q.i })) });
  const { year, least, room: rooms, zones, highs: small, same } = LEVEL_FRAMES[tf], P = pivots(B, swing), Z = pivots(B, small), atr = atrSeries(B), extra = pivots(weeks, WEEKLY_ZONES.swing).filter(x => x.t === "H"); let p = 0, z = 0, e = 0, held: Level | null = null;
  for (let i = 0; i < B.length; i++) {
    while (p < P.length && P[p].seen <= i) p++;
    while (z < Z.length && Z[z].seen <= i) z++;
    while (e < extra.length && (i === B.length - 1 || (weeks[extra[e].seen + 1]?.d ?? "9999") <= B[i + 1].d)) e++;
    own?.step(); if (i < least - 1) continue;
    const close = B[i].c, share = atr[i] / close, room = rooms * atr[i], known = Z.slice(0, z), tops = known.filter(x => x.t === "H"), turns = P.slice(0, p), singles = turns.map(alone), peaks = (zones ? turns.filter(x => x.t === "H") : tops).map(alone), depth = lastFall(B, i, known, small);
    const recent = zones ? known.filter(x => x.i > i - zones.window) : [];
    const at = (c: number) => (zones ? withNearest(listed(zonesFrom(recent, share, zones), c), recent, c) : []), smaller = known.map(alone), under = (bands: Level[], c: number) => [bands, singles].find(x => levelUnder(x, c)) ?? smaller;
    let low = Infinity, high = 0; for (let j = Math.max(0, i - year + 1); j <= i; j++) { low = Math.min(low, B[j].l); high = Math.max(high, B[j].h); }
    const card = (support: Level | null, bands: Level[], c: number) => {
      const make = (below: Level[]) => cardLevels(c, room, same, depth, support, bands.some(b => b.hi > c) ? bands : peaks, below, [...tops, ...extra.slice(0, e)].map(x => x.p), Math.min(low, c - room), high, zones ? 0 : room);
      if (own) { const { major } = own.now(c); return { i, atr: atr[i], levels: own.zones.filter(x => x.role === "support").map(asLevel), ...make([]), major: major?.lo ?? null, majorTurns: major?.swings.length ?? 0 }; }
      // An older level fills in when the zones hold none further down, then a smaller turn.
      let l = make(bands); for (const older of [turns, known]) if (l.major == null) l = make(zonesFrom(older, share, WEEKLY_ZONES));
      return { i, atr: atr[i], levels: under(bands, c), ...l };
    };
    const bands = at(close), zone = own?.now().primary, mine = zone ? asLevel(zone) : null;
    // A new turn can widen a daily zone downwards. The support shown stays until a close below it.
    const keep = (h: Level): Level | null => (close >= h.lo && (!mine || mine.lo < h.lo) ? { ...h, touches: mine && mine.hi >= h.lo ? mine.touches : h.touches } : mine);
    const kept: Level | null = !own ? holdSupport(held, under(bands, close), close) : held ? keep(held) : mine; held = kept;
    const later = (day: number) => {
      // The daily view has no unfinished bar to look inside.
      if (own) return { ...card(kept, bands, close), lost: null };
      const ref = Math.min(day, close), now = at(ref), gone = kept != null && day < kept.lo;
      return { ...card(gone ? levelUnder(under(now, ref), ref) : kept, now, ref), lost: gone ? kept.lo : null };
    };
    yield { ...card(kept, bands, close), later };
  }
}
/** The levels after the last bar of B and the latest finished day, or null when the history is too short. */
export function levelsNow(B: Bar[], tf: LevelFrame, day: number, weeks: Bar[] = []) { let last = null; for (const x of levelHistory(B, tf, undefined, weeks)) last = x; return last && last.later(day); }
