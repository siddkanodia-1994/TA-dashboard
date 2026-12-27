// How stocks moved after each DeMark 9 and 13, daily (60 days) and weekly (26 weeks), against the average stock from the same date.
// Writes "demark" in lib/record.json. Usage: npx tsx research/demark.ts <folder of Yahoo files from download.py>
import { demark } from "../lib/engine/demark";
import { stocks, study, save } from "./common";
const all = stocks(process.argv[2]), out: Record<string, any> = {};
for (const tf of ["daily", "weekly"] as const) {
  const s = study(all, tf), at: Record<string, [number, number][]> = {};
  s.bars.forEach((B, k) => { for (const e of demark(B).events) if (s.usable(k, e.i)) (at[e.name] ??= []).push([k, e.i]); });
  out[tf] = Object.fromEntries(Object.entries(at).sort().map(([name, c]) => [name, { n: c.length, ...s.excess(c) }]));
  console.log(tf); console.table(out[tf]);
}
save("demark", out);
