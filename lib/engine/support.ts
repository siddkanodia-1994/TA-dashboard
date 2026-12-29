import { type Bar, atrSeries } from "./indicators";
// Primary and major support of the summary card's daily view. The owner marked its levels on BSE Ltd as correct on 29 Dec 2026.
// `supports` reads finished days from oldest to newest and keeps every zone's state, so nothing it says about a day can depend on a later one.
// The principles (old lows and range bases support, broken resistance supports, a break needs a close) are published. Every number below is a setting of ours, not an expert rule.

export const SUPPORT = {
  /** Candles on each side of a swing high or low. */ pivot: 5,
  /** Candles in which the move away from a swing is measured. */ observe: 20,
  /** Half width of a zone, and the distance within which levels are one zone, in ATRs. A merged zone is at most `widest`. */ half: 0.25, join: 0.5, widest: 1.5,
  /** Trading range: fewest and most candles, greatest height in ATRs. */ least: 15, most: 120, height: 8,
  /** Breakout, in ATRs above the zone: the first of two closes, or one strong close on `volume` times the average of the `volumeBars` candles before it. */ buffer: 0.1, strong: 0.5, volume: 1.5, volumeBars: 20,
  /** Moves away from a level in ATRs: one that makes it weak rather than unconfirmed, and a major one. */ meaningful: 1, major: 3,
};
const S = SUPPORT;
/** `reaction` is the furthest move away within `observe` candles, in ATRs at the swing. */
export type Swing = { side: "high" | "low"; p: number; i: number; atr: number; reaction: number };
export type SupportZone = {
  lo: number; hi: number; /** Average of `prices`. */ ref: number; role: "support" | "resistance"; swings: Swing[]; /** Edge of a trading range. */ range: boolean; prices: number[];
  /** Visits that price turned away from by one ATR. */ held: number; away: boolean; testing: boolean; /** The last close above it still needs a second one. */ waiting: boolean;
};
const reaction = (z: SupportZone) => z.swings.reduce((m, s) => Math.max(m, s.reaction), 0);
/** 3 strong, 2 moderate, 1 weak, 0 unconfirmed. Three things count: a move away of over 3 ATR, the edge of a trading range, and two successful tests. */
export function strength(z: SupportZone, i: number): 0 | 1 | 2 | 3 {
  const n = +(reaction(z) > S.major) + +z.range + +(z.held >= 2);
  return (n || (reaction(z) >= S.meaningful && z.swings.some(x => i >= x.i + S.observe) ? 1 : 0)) as 0 | 1 | 2 | 3;
}
/** A confirmed swing at bar t: higher than every candle on its left, and not lower than any on its right. */
function swingAt(B: Bar[], t: number) {
  let high = true, low = true;
  for (let k = 1; k <= S.pivot; k++) { high &&= B[t].h > B[t - k].h && B[t].h >= B[t + k].h; low &&= B[t].l < B[t - k].l && B[t].l <= B[t + k].l; }
  return { high, low };
}
/** Touches of a range's edges in order, "U" and "D". A second touch of one edge counts only after price has crossed the middle. */
function edgeTouches(B: Bar[], from: number, to: number, lo: number, hi: number, near: number): string {
  let out = "", up = true, down = true; const mid = (lo + hi) / 2;
  for (let j = from; j <= to; j++) {
    if (up && B[j].h >= hi - near) { out += "U"; up = false; } else if (down && B[j].l <= lo + near) { out += "D"; down = false; }
    if (B[j].l < mid) up = true; if (B[j].h > mid) down = true;
  }
  return out;
}
/** The longest sideways range ending at bar i: each edge touched twice, and the touches not all of one edge before the other. */
function rangeAt(B: Bar[], i: number, atr: number, from: number): { lo: number; hi: number } | null {
  const los: number[] = [], his: number[] = []; let lo = Infinity, hi = -Infinity;
  for (let j = i; j >= Math.max(from, i - S.most + 1); j--) { lo = Math.min(lo, B[j].l); hi = Math.max(hi, B[j].h); if (hi - lo > S.height * atr) break; los.push(lo); his.push(hi); }
  for (let n = los.length; n >= S.least; n = n > 40 ? Math.max(40, Math.floor(n * 0.93)) : n - 1) {
    const t = edgeTouches(B, i - n + 1, i, los[n - 1], his[n - 1], S.join * atr);
    if ((t.match(/U/g)?.length ?? 0) >= 2 && (t.match(/D/g)?.length ?? 0) >= 2 && t.replace(/(.)\1+/g, "$1").length >= 3 && his[n - 1] > los[n - 1]) return { lo: los[n - 1], hi: his[n - 1] };
  }
  return null;
}
const minTick = (p: number) => (p < 250 ? 0.01 : 0.05);

/** Call `step` for each finished bar in turn, then `now` for the levels at its close. Without traded volume, as for an index, only two closes confirm a breakout. */
export function supports(B: Bar[]) {
  const atr = atrSeries(B), zones: SupportZone[] = []; let open: Swing[] = [], range: { lo: number; hi: number; end: number | null; waiting: boolean } | null = null, i = -1;
  /** The zone of the latest confirmed breakout keeps its own edges: no other zone absorbs it. */ let latest: SupportZone | null = null;
  const own = (p: number, a: number) => Math.max(S.half * a, minTick(p)), mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  function add(p: number, role: SupportZone["role"], a: number, swing: Swing | null) {
    let z: SupportZone | null = null; const w = own(p, a);
    for (const x of zones) if (Math.abs(x.ref - p) <= S.join * a && Math.max(x.hi, p + w) - Math.min(x.lo, p - w) <= S.widest * a && (!z || Math.abs(x.ref - p) < Math.abs(z.ref - p))) z = x;
    if (!z) zones.push((z = { lo: p - w, hi: p + w, ref: p, role, swings: swing ? [swing] : [], range: !swing, prices: [p], held: 0, away: false, testing: false, waiting: false }));
    else {
      z.lo = Math.min(z.lo, p - w); z.hi = Math.max(z.hi, p + w); z.prices.push(p); z.ref = mean(z.prices);
      // A swing just outside the old edges is a visit that `visit` did not see.
      if (swing) { if (z.away) { z.away = false; z.testing = true; } z.swings.push(swing); } else z.range = true;
    }
    // Overlapping zones with the same role become one, unless that would make a wide band.
    for (let k = zones.length - 1; k >= 0; k--) {
      const x = zones[k]; if (x === z || x.role !== z.role || x.lo > z.hi || x.hi < z.lo || Math.max(x.hi, z.hi) - Math.min(x.lo, z.lo) > S.widest * a || x.waiting || z.waiting || x === latest) continue;
      z.lo = Math.min(x.lo, z.lo); z.hi = Math.max(x.hi, z.hi); z.swings = [...x.swings, ...z.swings].sort((q, r) => q.i - r.i); z.range ||= x.range; z.prices = [...x.prices, ...z.prices]; z.ref = mean(z.prices);
      z.held = Math.max(x.held, z.held); z.away &&= x.away; z.testing ||= x.testing; zones.splice(k, 1);
    }
  }
  /** Price must first close one ATR away, then come back. The visit is successful once price closes one ATR away again. */
  function visit(z: SupportZone, b: Bar, a: number) {
    const up = z.role === "support", gone = up ? b.c >= z.hi + a : b.c <= z.lo - a;
    if (z.away && (up ? b.l <= z.hi : b.h >= z.lo)) { z.away = false; z.testing = true; }
    if (gone) { if (z.testing) z.held++; z.testing = false; z.away = true; }
  }
  const flip = (z: SupportZone, role: SupportZone["role"]) => { z.role = role; z.away = false; z.testing = false; z.waiting = false; };
  const react = (x: Swing, b: Bar) => { x.reaction = Math.max(x.reaction, (x.side === "high" ? x.p - b.l : b.h - x.p) / x.atr); };
  function step() {
    i++; const b = B[i], a = atr[i]; if (!Number.isFinite(a) || !i) return;
    let before = 0; if (i >= S.volumeBars) for (let j = i - S.volumeBars; j < i; j++) before += B[j].v;
    const heavy = before > 0 && (b.v * S.volumeBars) / before >= S.volume;
    const route = (hi: number, waiting: boolean) => (waiting ? (b.c > hi ? "confirmed" : null) : heavy && b.c >= hi + S.strong * a ? "confirmed" : b.c > hi + S.buffer * a ? "first" : null);
    let broke: SupportZone | null = null;
    for (const z of zones) {
      if (z.role === "support") { if (b.c < z.lo) { flip(z, "resistance"); continue; } }
      else { const r = route(z.hi, z.waiting); if (r === "confirmed") { flip(z, "support"); if (!broke || z.hi > broke.hi) broke = z; continue; } z.waiting = r === "first"; }
      visit(z, b, a);
    }
    if (range && range.end == null) {
      const w = own(range.hi, a), r = route(range.hi + w, range.waiting);
      if (r === "confirmed" || b.c < range.lo - w) range.end = i; else range.waiting = r === "first";
    }
    if (!range || range.end != null) {
      const found = i >= S.least ? rangeAt(B, i, a, range ? range.end! + 1 : 0) : null;
      if (found) { range = { ...found, end: null, waiting: false }; add(found.hi, "resistance", a, null); add(found.lo, "support", a, null); }
    }
    // The last candle on the right has closed, so the swing is confirmed today.
    const t = i - S.pivot;
    if (t >= S.pivot && Number.isFinite(atr[t])) {
      const at = swingAt(B, t);
      for (const side of ["high", "low"] as const) if (at[side]) {
        const x: Swing = { side, p: side === "high" ? B[t].h : B[t].l, i: t, atr: atr[t], reaction: 0 }; open.push(x);
        for (let j = t + 1; j < i; j++) react(x, B[j]);
        add(x.p, side === "high" ? "resistance" : "support", atr[t], x);
      }
    }
    open = open.filter(x => i <= x.i + S.observe); for (const x of open) react(x, b);
    latest = broke ?? latest;
  }
  /** Primary: the nearest support zone that `price` is not below. Major: the nearest zone of the strongest class below it. */
  function now(price = B[i].c) {
    const all = zones.filter(z => z.role === "support" && z.lo <= price), gap = (z: SupportZone) => Math.max(0, price - z.hi);
    const primary = all.reduce<SupportZone | null>((x, z) => (!x || gap(z) < gap(x) || (gap(z) === gap(x) && z.lo > x.lo) ? z : x), null);
    const major = primary && all.filter(z => z.hi < primary.lo).reduce<SupportZone | null>((x, z) => { const d = x ? strength(z, i) - strength(x, i) : 1; return d > 0 || (d === 0 && z.hi > x!.hi) ? z : x; }, null);
    return { primary, major };
  }
  return { zones, step, now };
}
