// Backtests the chart patterns with the dashboard's own code and writes them to "patterns" in lib/record.json:
// "records" for daily charts (60 days after the breakout) and "weekly" for weekly charts (26 weeks).
// Usage: npx tsx research/patterns.ts <folder of Yahoo files from download.py>
import { scan, follow, DAILY, WEEKLY, STRONG } from "../lib/engine/shapes";
import { simulate } from "../lib/analyze";
import { stocks, study, save, mean, round, share, FRAMES } from "./common";
const all = stocks(process.argv[2]), out: Record<string, any> = {};
for (const tf of ["daily", "weekly"] as const) {
  const s = study(all, tf), H = FRAMES[tf].ahead, cases: any[] = [];
  s.bars.forEach((B, k) => {
    for (const e of scan(B, tf === "daily" ? DAILY : WEEKLY).events) {
      if (!s.usable(k, e.at)) continue;
      const hit = follow(B, e, e.at + H), sim = e.side === "up" && tf === "daily" ? simulate(B, e.at, e.stop) : null;
      cases.push({ name: e.name, side: e.side, strong: e.volume >= STRONG, at: [k, e.at], ret: sim?.ret, r: sim?.r, h1: +hit.hit1, h2: +hit.hit2, st: +hit.stopped, ref: s.random(k, e.at, e) });
    }
  });
  const table: Record<string, any> = {};
  for (const name of [...new Set(cases.map(c => c.name))].sort()) {
    const c = cases.filter(x => x.name === name), ref = c.flatMap(x => x.ref), sim = c.filter(x => x.ret != null);
    table[name] = {
      n: c.length, side: c[0].side, hit1: share(c.map(x => x.h1)), hit2: share(c.map(x => x.h2)), stopped: share(c.map(x => x.st)),
      randomHit1: share(ref.map((x: number[]) => x[0])), randomHit2: share(ref.map((x: number[]) => x[1])), ...s.excess(c.map(x => x.at)),
      ...(sim.length ? { win: share(sim.map(x => +(x.ret > 0))), avg: round(100 * mean(sim.map(x => x.ret)), 1), r: round(mean(sim.map(x => x.r)), 2) } : {}),
    };
  }
  console.log(tf, s.bars.length); console.table(table);
  for (const strong of [true, false]) { const c = cases.filter(x => x.side === "up" && x.strong === strong); console.log(strong ? "strong volume" : "light volume", c.length, "target 1", share(c.map(x => x.h1)), "random", share(c.flatMap(x => x.ref).map((x: number[]) => x[0])), s.excess(c.map(x => x.at))); }
  out[tf] = table;
}
save("patterns", { stocks: all.length, asOf: study(all, "daily").asOf, records: out.daily, weekly: out.weekly });
