// Prints TypeScript signals for saved Yahoo files, to compare with the Python backtest.
import fs from "node:fs";
import { allSignals } from "../lib/analyze";
const out: Record<string, string[]> = {};
for (const s of process.argv.slice(2)) {
  const r = JSON.parse(fs.readFileSync(`/home/claude/bt/data/${s}.json`, "utf8")).chart.result[0], q = r.indicators.quote[0];
  const B: any[] = [];
  r.timestamp.forEach((t: number, k: number) => { const [o, h, l, c, v] = [q.open[k], q.high[k], q.low[k], q.close[k], q.volume[k]];
    if ([o, h, l, c].includes(null) || !v || c <= 0 || o <= 0) return;
    B.push({ d: new Date((t + 19800) * 1000).toISOString().slice(0, 10), o, h, l, c, v }); });
  out[s] = allSignals(B).filter(x => x.i >= 210).map(x => `${x.name}|${x.i}`);
}
console.log(JSON.stringify(out));
