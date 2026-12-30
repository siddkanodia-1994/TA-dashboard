// Compares turn sizes for the monthly bands of the Levels chart, and prints the result. The page shows no record for them.
// On every third month: once price reached the nearest band of two or more turns, did it move one ATR away before a close beyond the band, within 12 months?
// The benchmark is the same distances from five random months of the same stock.
// Usage: npx tsx research/months.ts <folder of Yahoo files from universe.py>
import { monthly, atrSeries, type Bar } from "../lib/engine/indicators";
import { pivots } from "../lib/engine/elliott";
import { zonesFrom, listed, CHART, MONTHLY_ZONES } from "../lib/engine/zones";
import { stocks, share, round, mean } from "./common";
const all = stocks(process.argv[2]).map(monthly), AHEAD = 12, FIRST = 24, JUMP = 0.8, rows: Record<string, unknown> = {};
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const jumps = (B: Bar[], i: number) => { for (let j = Math.max(1, i - 6); j <= i + AHEAD; j++) if (Math.abs(B[j].c / B[j - 1].c - 1) > JUMP) return true; return false; };
/** near and far: the band's edges over the close of bar i. Null if price never reached it or neither happened. */
function hold(B: Bar[], i: number, up: boolean, near: number, far: number, dist: number): number | null {
  const N = B[i].c * near, F = B[i].c * far, goal = N * (up ? 1 + dist : 1 / (1 + dist)); let reached = false;
  for (let j = i + 1; j <= i + AHEAD; j++) {
    if (!reached) { if (up ? B[j].l <= N : B[j].h >= N) reached = true; else continue; if (up ? B[j].c < F : B[j].c > F) return 0; continue; }
    if (up ? B[j].h >= goal : B[j].l <= goal) return 1;
    if (up ? B[j].c < F : B[j].c > F) return 0;
  }
  return null;
}
for (const swing of [0.1, 0.15, 0.2, 0.25]) {
  const got = { support: [] as number[], resistance: [] as number[] }, random = { support: [] as number[], resistance: [] as number[] }, bands: number[] = [], scale = { ...MONTHLY_ZONES, swing };
  for (const B of all) {
    const P = pivots(B, swing), atr = atrSeries(B), at = (i: number) => zonesFrom(P.filter(p => p.seen <= i && p.i > i - scale.window), atr[i] / B[i].c, scale, CHART.apart), last = B.length - 1;
    if (last >= FIRST) bands.push(listed(at(last), B[last].c, CHART.shown).length);
    for (let i = FIRST; i + AHEAD < B.length; i += 3) {
      if (jumps(B, i)) continue; const c = B[i].c, Z = at(i).filter(z => z.touches.length > 1), dist = atr[i] / c;
      for (const [side, z] of [["support", Z.findLast(z => z.hi < c)], ["resistance", Z.find(z => z.lo > c)]] as const) {
        if (!z) continue; const up = side === "support", near = (up ? z.hi : z.lo) / c, far = (up ? z.lo : z.hi) / c, x = hold(B, i, up, near, far, dist); if (x != null) got[side].push(x);
        for (let t = 0; t < 5; t++) { const k = FIRST + Math.floor(rnd() * (B.length - FIRST - AHEAD)), r = jumps(B, k) ? null : hold(B, k, up, near, far, dist); if (r != null) random[side].push(r); }
      }
    }
  }
  rows[`${100 * swing}%`] = { bands: round(mean(bands), 1), nSupport: got.support.length, support: share(got.support), randomSupport: share(random.support), nResistance: got.resistance.length, resistance: share(got.resistance), randomResistance: share(random.resistance) };
}
console.table(rows);
