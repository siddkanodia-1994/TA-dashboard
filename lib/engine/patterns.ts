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
      const hits: number[] = []; for (let j = i - 40; j < i; j++) if (H[j] >= top * 0.98) hits.push(j);
      if (hits.length >= 3 && hits[hits.length - 1] - hits[0] >= 10) {
        const a = min(L, i - 40, i - 27), b = min(L, i - 27, i - 14), c = min(L, i - 14, i);
        if (a < b * 0.985 && b < c * 0.985 && (top - a) / top < 0.25) add("Ascending triangle breakout", i, c, 20, top);
      }
    }
    for (const F of [8, 12, 15]) {
      const pole = i - F - 15 >= 0 ? C[i - F] / C[i - F - 15] - 1 : 0;
      if (!(vol && pole > 0.2)) continue;
      const fh = max(H, i - F, i), fl = min(L, i - F, i), ph = max(H, i - F - 15, i - F + 1);
      if (fh <= ph * 1.03 && fl > ph * 0.88 && C[i] > fh && C[i - 1] <= fh) { add("Flag / pennant breakout", i, fl, 20, fh); break; }
    }
    for (const W of [60, 90, 130]) {
      if (!vol) break;
      const cup = cupShape(H, L, i, W);
      if (cup && C[i] > cup.rim && C[i - 1] <= cup.rim) { add("Cup and handle breakout", i, cup.handleLow, 20, cup.rim); break; }
    }
    if (vol && C[i] > max(H, i >= 250 ? i - 250 : 0, i)) add("52-week high breakout on volume", i, min(L, i - 10, i + 1), 40);
  }
  return out;
}
function cupShape(H: number[], L: number[], i: number, W: number): { rim: number; handleLow: number } | null {
  if (i - W < 0) return null;
  const hh = H.slice(i - W, i - 10), third = hh.slice(0, Math.floor(hh.length / 3));
  const left = Math.max(...third), a = i - W + third.indexOf(left);
  if (i - a < 40) return null;
  const seg = L.slice(a, i - 10), bot = Math.min(...seg), j = seg.indexOf(bot), depth = 1 - bot / left;
  if (!(depth >= 0.12 && depth <= 0.35 && j / seg.length >= 0.25 && j / seg.length <= 0.75)) return null;
  const rim = i - 5 > a + j ? Math.max(...H.slice(a + j, i - 5)) : 0;
  const handleLow = Math.min(...L.slice(i - 10, i));
  if (!(rim >= left * 0.95 && rim <= left * 1.05 && 1 - handleLow / rim >= 0.03 && 1 - handleLow / rim <= 0.12)) return null;
  if (seg.filter(x => x < bot + (left - bot) * 0.33).length < seg.length * 0.15) return null;
  return { rim, handleLow };
}
/** Patterns that are built but have not broken out yet. */
export function forming(B: Bar[]): Forming[] {
  const i = B.length, H = B.map(b => b.h), L = B.map(b => b.l), C = B.map(b => b.c), out: Forming[] = [];
  if (i < 210) return out;
  const top = Math.max(...H.slice(i - 40));
  const hits: number[] = []; for (let j = i - 40; j < i; j++) if (H[j] >= top * 0.98) hits.push(j);
  const a = Math.min(...L.slice(i - 40, i - 27)), b = Math.min(...L.slice(i - 27, i - 14)), c = Math.min(...L.slice(i - 14));
  if (hits.length >= 3 && hits[hits.length - 1] - hits[0] >= 10 && a < b * 0.985 && b < c * 0.985 && (top - a) / top < 0.25 && C[i - 1] <= top)
    out.push({ name: "Ascending triangle", level: top, note: "Flat top with rising lows; breakout needs a close above the level on high volume" });
  for (const W of [60, 90, 130]) {
    const cup = cupShape(H, L, i, W);
    if (cup && C[i - 1] <= cup.rim) { out.push({ name: "Cup and handle", level: cup.rim, note: "Handle in progress; breakout needs a close above the rim on high volume" }); break; }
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
