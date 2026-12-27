// How stocks moved after each DeMark 9 and 13, daily (60 days) and weekly (26 weeks), against the average stock from the same date.
// "levels" is how often the drawn target came before the stop once a signal triggered, against random days with the same distances.
// Writes "demark" in lib/record.json. Usage: npx tsx research/demark.ts <folder of Yahoo files from download.py>
import type { Bar } from "../lib/engine/indicators";
import { demark, demarkPlan, followPlan, PLAN_BARS } from "../lib/engine/demark";
import { stocks, study, save, share, FRAMES } from "./common";
const all = stocks(process.argv[2]), out: Record<string, any> = {};
for (const tf of ["daily", "weekly"] as const) {
  const s = study(all, tf), at: Record<string, [number, number][]> = {};
  s.bars.forEach((B, k) => { for (const e of demark(B).events) if (s.usable(k, e.i)) (at[e.name] ??= []).push([k, e.i]); });
  out[tf] = Object.fromEntries(Object.entries(at).sort().map(([name, c]) => [name, { n: c.length, ...s.excess(c) }]));
  const H = FRAMES[tf].ahead, tally: Record<string, { fired: number[]; hit: number[]; random: number[] }> = {};
  /** Target touched before a close beyond the stop, within H bars. */
  const wins = (B: Bar[], at: number, up: boolean, stop: number, target: number) => {
    for (let j = at + 1; j <= at + H && j < B.length; j++) {
      if (up ? B[j].c < stop : B[j].c > stop) return 0;
      if (up ? B[j].h >= target : B[j].l <= target) return 1;
    }
    return 0;
  };
  let live = 0;
  s.bars.forEach((B, k) => {
    const d = demark(B); if (demarkPlan(d, B, B.length, PLAN_BARS[tf])) live++;
    for (const e of d.events) {
      if (!s.usable(k, e.i)) continue;
      const t = (tally[e.name] ??= { fired: [], hit: [], random: [] }), p = followPlan(e, B, B.length, e.i + H), up = p.side === "buy", at = p.fired;
      // A trigger bar that itself reached the target or the stop left nothing to trade.
      const open = at != null && followPlan(e, B, B.length, at).state === "triggered";
      if (at != null && !s.usable(k, at)) continue;
      t.fired.push(+open); if (!open) continue;
      t.hit.push(wins(B, at!, up, p.stop, p.target));
      for (const i of s.days(k)) { const f = B[i].c / B[at!].c; t.random.push(wins(B, i, up, p.stop * f, p.target * f)); }
    }
  });
  for (const [name, t] of Object.entries(tally)) out[tf][name].levels = { n: t.hit.length, fired: share(t.fired), hit: share(t.hit), random: share(t.random) };
  console.log(`${live} of ${s.bars.length} have live levels today`);
  console.log(tf); console.table(Object.fromEntries(Object.entries(out[tf]).map(([k, v]: any) => [k, { ...v, ...v.levels, n: v.n, cases: v.levels.n }])));
}
save("demark", out);
