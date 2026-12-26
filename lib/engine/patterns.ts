import { Bar, sma, rsi, trueRange } from "./indicators";
export type Signal = { name: string; i: number; stop: number | null; level?: number };
export type Forming = { name: string; level: number; note: string };
// Same rules as the backtest, so live signals and their measured record match.
export function patternSignals(B: Bar[]): Signal[] {
  const n = B.length, O = B.map(b => b.o), H = B.map(b => b.h), L = B.map(b => b.l), C = B.map(b => b.c), V = B.map(b => b.v);
  const r = rsi(C), s50 = sma(C, 50), s200 = sma(C, 200), atr = sma(trueRange(B), 14), v20 = sma(V, 20);
  const out: Signal[] = [], last: Record<string, number> = {};
  const min = (a: number[], x: number, y: number) => Math.min(...a.slice(x, y));
  const max = (a: number[], x: number, y: number) => Math.max(...a.slice(x, y));
  const add = (name: string, i: number, stop: number | null, gap = 20, level?: number) => {
    if (i - (last[name] ?? -99) >= gap) { out.push({ name, i, stop, level }); last[name] = i; }
  };
  for (let i = 210; i < n; i++) {
    if (r[i - 1] < 30 && r[i] >= 30) add("RSI recovers above 30", i, min(L, i - 10, i + 1), 10);
    if (s50[i - 1] <= s200[i - 1] && s50[i] > s200[i]) add("Golden cross 50/200", i, min(L, i - 30, i + 1));
    if (s50[i - 1] >= s200[i - 1] && s50[i] < s200[i]) add("Death cross", i, null);
    const rg = H[i] - L[i], body = Math.abs(C[i] - O[i]), lw = Math.min(O[i], C[i]) - L[i], up = H[i] - Math.max(O[i], C[i]);
    if (rg > 0 && rg >= 0.8 * atr[i]) {
      if (lw >= 2 * body && up <= 0.15 * rg && body <= 0.35 * rg && C[i - 1] < C[i - 8] * 0.95 && L[i] <= min(L, i - 10, i + 1)) add("Hammer", i, L[i], 5);
      if (up >= 2 * body && lw <= 0.15 * rg && body <= 0.35 * rg && C[i - 1] > C[i - 8] * 1.05 && H[i] >= max(H, i - 10, i + 1)) add("Shooting star", i, null, 5);
    }
    const vol = V[i] > 1.5 * v20[i - 1];
    const top = max(H, i - 40, i);
    if (vol && C[i] > top && C[i - 1] <= top) {
      const t = triangleShape(H, L, i);
      if (t) add("Ascending triangle breakout", i, t.lows[2].p, 20, t.top);
    }
    if (vol) {
      const f = flagShape(H, L, C, i, fh => C[i] > fh && C[i - 1] <= fh);
      if (f) add("Flag / pennant breakout", i, f.low.p, 20, f.high.p);
    }
    for (const W of [60, 90, 130]) {
      if (!vol) break;
      const cup = cupShape(H, L, i, W);
      if (cup && C[i] > cup.rim.p && C[i - 1] <= cup.rim.p) { add("Cup and handle breakout", i, cup.handle.p, 20, cup.rim.p); break; }
    }
    if (vol && C[i] > max(H, i >= 250 ? i - 250 : 0, i)) add("52-week high breakout on volume", i, min(L, i - 10, i + 1), 40);
  }
  return out;
}
type At = { i: number; p: number };
const highest = (a: number[], x: number, y: number): At => { let k = x; for (let j = x + 1; j < y; j++) if (a[j] > a[k]) k = j; return { i: k, p: a[k] }; };
const lowest = (a: number[], x: number, y: number): At => { let k = x; for (let j = x + 1; j < y; j++) if (a[j] < a[k]) k = j; return { i: k, p: a[k] }; };
// The shape rules below look only at bars before i, so they serve both breakouts on bar i and shapes still forming (i = number of bars).
/** Flat top touched at least three times with three rising lows, over 40 bars. */
export function triangleShape(H: number[], L: number[], i: number): { top: number; hits: At[]; lows: At[] } | null {
  const top = highest(H, i - 40, i).p, hits: At[] = [];
  for (let j = i - 40; j < i; j++) if (H[j] >= top * 0.98) hits.push({ i: j, p: H[j] });
  if (!(hits.length >= 3 && hits[hits.length - 1].i - hits[0].i >= 10)) return null;
  const lows = [lowest(L, i - 40, i - 27), lowest(L, i - 27, i - 14), lowest(L, i - 14, i)], [a, b, c] = lows.map(x => x.p);
  return a < b * 0.985 && b < c * 0.985 && (top - a) / top < 0.25 ? { top, hits, lows } : null;
}
/** A rise of over 20% in 15 bars, then a tight pause of 8, 12 or 15 bars near its high. */
export function flagShape(H: number[], L: number[], C: number[], i: number, accept: (flagHigh: number) => boolean): { F: number; base: At; pole: At; high: At; low: At } | null {
  for (const F of [8, 12, 15]) {
    const s = i - F - 15;
    if (s < 0 || !(C[i - F] / C[s] - 1 > 0.2)) continue;
    const high = highest(H, i - F, i), low = lowest(L, i - F, i), pole = highest(H, s, i - F + 1);
    if (high.p <= pole.p * 1.03 && low.p > pole.p * 0.88 && accept(high.p)) return { F, base: lowest(L, s, pole.i + 1), pole, high, low };
  }
  return null;
}
/** Rounded base of 12-35% with matching rims, then a 3-12% handle in the last 10 bars. */
export function cupShape(H: number[], L: number[], i: number, W: number): { left: At; bottom: At; rim: At; handle: At } | null {
  if (i - W < 0) return null;
  const left = highest(H, i - W, i - W + Math.floor((W - 10) / 3)), a = left.i;
  if (i - a < 40) return null;
  const seg = L.slice(a, i - 10), bottom = lowest(L, a, i - 10), bot = bottom.p, j = bottom.i - a, depth = 1 - bot / left.p;
  if (!(depth >= 0.12 && depth <= 0.35 && j / seg.length >= 0.25 && j / seg.length <= 0.75)) return null;
  if (!(i - 5 > bottom.i)) return null;
  const rim = highest(H, bottom.i, i - 5), handle = lowest(L, i - 10, i);
  if (!(rim.p >= left.p * 0.95 && rim.p <= left.p * 1.05 && 1 - handle.p / rim.p >= 0.03 && 1 - handle.p / rim.p <= 0.12)) return null;
  if (seg.filter(x => x < bot + (left.p - bot) * 0.33).length < seg.length * 0.15) return null;
  return { left, bottom, rim, handle };
}
/** Patterns that are built but have not broken out yet. */
export function forming(B: Bar[]): Forming[] {
  const i = B.length, H = B.map(b => b.h), L = B.map(b => b.l), C = B.map(b => b.c), out: Forming[] = [];
  if (i < 210) return out;
  const t = triangleShape(H, L, i);
  if (t && C[i - 1] <= t.top)
    out.push({ name: "Ascending triangle", level: t.top, note: "Flat top with rising lows; breakout needs a close above the level on high volume" });
  for (const W of [60, 90, 130]) {
    const cup = cupShape(H, L, i, W);
    if (cup && C[i - 1] <= cup.rim.p) { out.push({ name: "Cup and handle", level: cup.rim.p, note: "Handle in progress; breakout needs a close above the rim on high volume" }); break; }
  }
  return out;
}
export function rsiDivergence(B: Bar[]): string | null {
  const C = B.map(b => b.c), r = rsi(C), n = B.length;
  if (n < 80) return null;
  const at = (x: number, y: number, f: (a: number, b: number) => boolean) => { let k = x; for (let j = x + 1; j < y; j++) if (f(C[j], C[k])) k = j; return k; };
  const lo1 = at(n - 60, n - 20, (a, b) => a < b), lo2 = at(n - 20, n, (a, b) => a < b);
  if (C[lo2] < C[lo1] && r[lo2] > r[lo1] + 3 && r[lo1] < 45) return "Bullish: price made a lower low, RSI did not";
  const hi1 = at(n - 60, n - 20, (a, b) => a > b), hi2 = at(n - 20, n, (a, b) => a > b);
  if (C[hi2] > C[hi1] && r[hi2] < r[hi1] - 3 && r[hi1] > 55) return "Bearish: price made a higher high, RSI did not";
  return null;
}
