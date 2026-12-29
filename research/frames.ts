// Backtests the summary card's weekly and monthly levels and writes them to "levelFrames" in lib/record.json.
// Closes above the confirmation level shown one bar earlier: does target 1 come before the stop? The benchmark is the
// same percentage stop and target from up to three random bars of the same stock. If one bar touches both, the stop counts.
// Weekly levels come from the zones, as on the card; monthly from single swings. Other swing sizes are printed for comparison. Daily levels are tested in levels.ts.
// Usage: npx tsx research/frames.ts <folder of Yahoo files from universe.py>
import { Bar, atrSeries, monthly, weekly } from "../lib/engine/indicators";
import { pivots } from "../lib/engine/elliott";
import { cardLevels, zoneLevels, LEVEL_FRAMES } from "../lib/engine/levels";
import { zonesFrom, listed, WEEKLY_ZONES } from "../lib/engine/zones";
import { stocks, save, round, share } from "./common";
/** ahead: bars followed. jump: a one-bar move this large makes the bars around it unusable. */
const TEST = {
  weekly: { build: weekly, ahead: 26, jump: 0.45, swings: [0.08, 0.12, 0.16] },
  monthly: { build: monthly, ahead: 12, jump: 0.6, swings: [0.12, 0.2, 0.3] },
};
const all = stocks(process.argv[2]), out: Record<string, unknown> = {};
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
for (const tf of ["weekly", "monthly"] as const) {
  const { build, ahead: H, jump, swings } = TEST[tf], { least, year, room, space, swing: used } = LEVEL_FRAMES[tf], rows: Record<string, unknown> = {};
  const sets = all.map(build).filter(B => B.length > least + H + 12);
  for (const swing of swings) {
    const hits: number[] = [], random: number[] = [], in5: number[] = [], gap: number[] = [];
    for (const B of sets) {
      const P = pivots(B, swing), atr = atrSeries(B), bad = [0], ZP = tf === "weekly" ? pivots(B, WEEKLY_ZONES.swing) : [], seen: typeof P = []; let known = 0, last = -H;
      for (let i = 1; i < B.length; i++) bad[i] = bad[i - 1] + (Math.abs(B[i].c / B[i - 1].c - 1) > jump ? 1 : 0);
      const usable = (i: number) => bad[i + H] === bad[Math.max(i - 30, 0)];
      const first = (i: number, stop: number, target: number) => { for (let j = i + 1; j <= i + H; j++) { if (B[j].l <= stop) return 0; if (B[j].h >= target) return 1; } return 0; };
      for (let i = least; i + H < B.length; i++) {
        const p = i - 1; while (known < P.length && P[known].seen <= p) known++;
        while (seen.length < ZP.length && ZP[seen.length].seen <= p) seen.push(ZP[seen.length]);
        if (!usable(i)) continue;
        const single = cardLevels(B, P.slice(Math.max(0, known - 30), known), atr[p], p, room, year, space), price = B[p].c;
        const turns = seen.filter(x => x.i > p - WEEKLY_ZONES.window);
        const l = tf === "weekly" ? zoneLevels(price, atr[p], listed(zonesFrom(turns, atr[p] / price, WEEKLY_ZONES), price, room * atr[p]), single, seen.filter(x => x.t === "H").map(x => x.p), room, space) : single;
        if (i % 5 === 0) { in5.push(+B.slice(i, i + 5).some((b: Bar) => b.c < l.support)); gap.push(1 - l.support / B[p].c); }
        if (B[i].c > l.trigger && B[p].c <= l.trigger && i - last >= H) {
          last = i; hits.push(first(i, l.stop, l.targets[0]));
          for (let k = 0; k < 3; k++) { const z = least + Math.floor(rnd() * (B.length - least - H)), f = B[z].c / B[i].c; if (usable(z)) random.push(first(z, l.stop * f, l.targets[0] * f)); }
        }
      }
    }
    const row = { stocks: sets.length, n: hits.length, hit1: share(hits), randomHit1: share(random), in5: share(in5), gap: round(100 * middle(gap), 1) };
    rows[`${100 * swing}%`] = row; if (swing === used) out[tf] = row;
  }
  console.log(tf); console.table(rows);
}
save("levelFrames", out);
