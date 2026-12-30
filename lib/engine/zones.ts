import { Bar, atrSeries, trueRange } from "./indicators";
import { pivots, Pivot } from "./elliott";
// Support and resistance zones, what price has done at them, and the order of its swings.
// A zone is a narrow price band in which price turned at least twice. A single turn is kept as a level of its own. Its role depends only on where price is: below price it is support, above it is resistance.
/** swing: smallest turn that counts. window: bars looked back. width: narrowest and widest zone, as a share of price. */
export type ZoneScale = { swing: number; window: number; width: [number, number]; /** If set, replaces `swing`: a turn is `ranges` times the stock's average bar range over the last `over` bars. */ own?: { ranges: number; over: number } };
// The fixed sizes the summary card reads (6% is also its swing size).
export const DAILY_ZONES: ZoneScale = { swing: 0.06, window: 500, width: [0.012, 0.04] };
export const WEEKLY_ZONES: ZoneScale = { swing: 0.1, window: 260, width: [0.02, 0.06] };
/** The bands of the Patterns view, with turns sized to each stock. The summary card keeps the fixed sizes above. */
export const DAILY_BANDS: ZoneScale = { ...DAILY_ZONES, own: { ranges: 1.5, over: 250 } };
export const WEEKLY_BANDS: ZoneScale = { ...WEEKLY_ZONES, own: { ranges: 2, over: 52 } };
/**
 * The smallest turn that counts at each bar, as a share of price. Each bar uses only itself and the bars before it, so a turn once found never vanishes.
 * It is at least `ranges` times the narrowest band, so that the turns in a band are larger than the band.
 */
export function turnSizes(B: Bar[], scale: ZoneScale): number[] {
  if (!scale.own) return B.map(() => scale.swing);
  const { ranges, over } = scale.own, tr = trueRange(B).map((x, i) => x / B[i].c); let sum = 0;
  return tr.map((x, i) => { sum += x - (i >= over ? tr[i - over] : 0); return i < 13 ? scale.swing : Math.max(ranges * scale.width[0], ranges * sum / Math.min(i + 1, over)); });
}
export const turnsOf = (B: Bar[], scale: ZoneScale): Pivot[] => pivots(B, turnSizes(B, scale));
export type Zone = { lo: number; hi: number; touches: Pivot[] };
/** Turned price away from both sides, so it has been support and resistance. */
export const flipped = (z: Zone) => z.touches.some(t => t.t === "H") && z.touches.some(t => t.t === "L");
/** Zones sit at least this many zone widths apart, or a chart would be striped with them. */
const APART = 1.5;
/** `atrShare` is NaN until there are enough bars for an ATR (under 14 finished weeks after a listing); the narrowest band is used then.
 * Groups swings into bands no wider than one normal bar's range (ATR), fullest band first. Swings just outside a band are left out. Single swings are kept as bands with one touch, and never push each other out. */
export function zonesFrom(swings: Pivot[], atrShare: number, scale: ZoneScale): Zone[] {
  const share = Math.min(scale.width[1], Math.max(scale.width[0], atrShare || 0)), w = 1 + share, clear = 1 + APART * share, out: Zone[] = [];
  let left = [...swings].sort((a, b) => a.p - b.p);
  while (left.length) {
    let at = 0, size = 0, last = -1;
    for (let a = 0, b = 0; a < left.length; a++) {
      while (b < left.length && left[b].p <= left[a].p * w) b++;
      if (b - a < size) continue;
      let recent = -1; for (let j = a; j < b; j++) recent = Math.max(recent, left[j].i);
      if (b - a > size || recent > last) { at = a; size = b - a; last = recent; }
    }
    const hit = left.slice(at, at + size), lo = hit[0].p, hi = hit[size - 1].p; left = size > 1 ? left.filter(p => p.p < lo / clear || p.p > hi * clear) : left.filter(p => p !== hit[0]);
    out.push({ lo, hi, touches: hit.sort((a, b) => a.i - b.i) });
  }
  return out.sort((a, b) => a.lo - b.lo);
}
/** Swings that were known by bar i and lie inside the window. */
const known = (P: Pivot[], i: number, scale: ZoneScale) => P.filter(p => p.seen <= i && p.i > i - scale.window);
export function zones(B: Bar[], scale: ZoneScale): Zone[] {
  const i = B.length - 1; return zonesFrom(known(turnsOf(B, scale), i, scale), atrSeries(B)[i] / B[i].c, scale);
}

const SHOWN = 3;
/**
 * The zones the page lists, highest first: up to three each side of the price with two or more turns, and any the price is in.
 * A single swing low (or a high above the price) joins them when it is nearer than every zone on its side.
 * With fewer than two zones on a side, the nearest single swings of either kind fill the gap, because they are the only other references.
 */
export function listed(all: Zone[], price: number): Zone[] {
  const many = all.filter(z => z.touches.length > 1);
  const counts = (z: Zone) => (z.lo > price ? z.lo > price * 1.005 && (z.touches.length > 1 || z.touches[0].t === "H") : z.lo < price && (z.touches.length > 1 || z.touches[0].t === "L"));
  const above = (a: Zone[]) => a.filter(z => z.lo > price), below = (a: Zone[]) => a.filter(z => z.hi < price).reverse();
  const side = (pick: (a: Zone[]) => Zone[]) => { 
    const z = pick(many).slice(0, SHOWN), near = pick(all.filter(counts)).slice(0, 1), fill = pick(all).filter(x => x.touches.length === 1).slice(0, Math.max(0, 2 - z.length));
    return pick([...new Set([...z, ...near, ...fill])].sort((a, b) => a.lo - b.lo));
  };
  return [...side(above).reverse(), ...many.filter(z => z.lo <= price && z.hi >= price), ...side(below)];
}

export type EventName = "Broke above resistance" | "Broke below support" | "Bounced off support" | "Turned back at resistance" | "Failed breakout" | "Failed breakdown" | "Breakout retest held" | "Breakdown retest held";
export type ZoneEvent = { name: EventName; side: "up" | "down"; i: number; zone: Zone };
export const QUIET = 10;  // bars before the same event at the same zone is reported again
const TRAP = 5, RETEST = 20; // bars after a break in which it can fail, or be retested
/**
 * What price did at its zones, bar by bar from `from`. Each bar is compared with the zones known the evening before, so nothing looks ahead.
 * Breaks and failures need a close beyond the whole zone. A turn needs a touch, a close back outside and a close in the better half of the bar.
 */
export function zoneEvents(B: Bar[], scale: ZoneScale, from: number): ZoneEvent[] {
  const P = turnsOf(B, scale), atr = atrSeries(B), out: ZoneEvent[] = []; let breaks: ZoneEvent[] = [];
  const same = (a: Zone, b: Zone) => a.lo <= b.hi && a.hi >= b.lo;
  for (let i = Math.max(from, 20); i < B.length; i++) {
    const p = i - 1, c0 = B[p].c, { h, l, c } = B[i], upper = c >= (h + l) / 2;
    const add = (name: EventName, side: "up" | "down", zone: Zone) => {
      for (let k = out.length - 1; k >= 0 && i - out[k].i <= QUIET; k--) if (out[k].name === name && same(out[k].zone, zone)) return;
      const e = { name, side, i, zone }; out.push(e); if (name.startsWith("Broke")) breaks.push(e);
    };
    breaks = breaks.filter(b => i - b.i <= RETEST);
    // Follow recent breaks first, because the break itself can change which swings form the zone.
    for (const b of [...breaks]) {
      const up = b.side === "up", z = b.zone;
      if (up ? c < z.lo : c > z.hi) { if (i - b.i <= TRAP) add(up ? "Failed breakout" : "Failed breakdown", up ? "down" : "up", z); breaks = breaks.filter(x => x !== b); }
      else if (i - b.i >= 2 && (up ? c0 > z.hi && l <= z.hi && c > z.hi && upper : c0 < z.lo && h >= z.lo && c < z.lo && !upper)) add(up ? "Breakout retest held" : "Breakdown retest held", b.side, z);
    }
    for (const z of zonesFrom(known(P, p, scale), atr[p] / c0, scale)) {
      if (z.touches.length < 2 || out.some(e => e.i === i && e.name.startsWith("Failed") && same(e.zone, z)) || l > z.hi && c0 > z.hi || h < z.lo && c0 < z.lo) continue;
      if (c0 <= z.hi && c > z.hi) add("Broke above resistance", "up", z);
      else if (c0 >= z.lo && c < z.lo) add("Broke below support", "down", z);
      else if (breaks.some(b => same(b.zone, z))) continue;
      else if (c0 > z.hi && c > z.hi && upper) add("Bounced off support", "up", z);
      else if (c0 < z.lo && c < z.lo && !upper) add("Turned back at resistance", "down", z);
    }
  }
  return out;
}

export type Structure = { state: "up" | "down" | "mixed"; /** Close beyond this swing ends the up or down order. */ turn: Pivot | null; broken: boolean; highs: [Pivot, Pivot]; lows: [Pivot, Pivot] };
/** Order of the last two swing highs and lows: both higher is up, both lower is down. `broken` means the last close has passed the swing that held it. */
export function structure(P: Pivot[], close: number): Structure | null {
  const highs = P.filter(p => p.t === "H").slice(-2), lows = P.filter(p => p.t === "L").slice(-2); if (highs.length < 2 || lows.length < 2) return null;
  const h = highs[1].p > highs[0].p, l = lows[1].p > lows[0].p, state = h && l ? "up" : !h && !l ? "down" : "mixed", turn = state === "up" ? lows[1] : state === "down" ? highs[1] : null;
  return { state, turn, broken: !!turn && (state === "up" ? close < turn.p : close > turn.p), highs: highs as [Pivot, Pivot], lows: lows as [Pivot, Pivot] };
}
