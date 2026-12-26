// Backtests the chart patterns with the dashboard's own code and writes them to "patterns" in lib/record.json.
// Usage: npx tsx research/patterns.ts <folder of Yahoo files from download.py>
import fs from "node:fs";
import type { Bar } from "../lib/engine/indicators";
import { scan, follow } from "../lib/engine/shapes";
import { allSignals, simulate } from "../lib/analyze";
const dir = process.argv[2], RECORD = new URL("../lib/record.json", import.meta.url);
function load(path: string): Bar[] {
  const r = JSON.parse(fs.readFileSync(path, "utf8")).chart.result[0], q = r.indicators.quote[0], B: Bar[] = [];
  r.timestamp.forEach((t: number, k: number) => {
    const o = q.open[k], h = q.high[k], l = q.low[k], c = q.close[k], v = q.volume[k];
    if (o == null || h == null || l == null || c == null || !v || c <= 0 || o <= 0) return;
    B.push({ d: new Date((t + 19800) * 1000).toISOString().slice(0, 10), o, h, l, c, v });
  });
  return B;
}
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const files = fs.readdirSync(dir).filter(f => f.endsWith(".json") && !f.startsWith("^")).sort();
const stocks: { fwd: Record<string, number>; cases: any[] }[] = [];
// Same exclusions as backtest.py: no 35% one-day jump from 30 bars before to 60 after.
for (const file of files) {
  let B: Bar[]; try { B = load(`${dir}/${file}`); } catch { continue; }
  if (B.length <= 300) continue;
  const n = B.length, bad = [0]; for (let i = 1; i < n; i++) bad[i] = bad[i - 1] + (Math.abs(B[i].c / B[i - 1].c - 1) > 0.35 ? 1 : 0);
  const usable = (i: number) => i >= 210 && i + 61 < n && bad[i + 60] === bad[Math.max(i - 30, 0)];
  const fwd: Record<string, number> = {}; for (let i = 210; i + 61 < n; i++) if (usable(i)) fwd[B[i].d] = B[i + 60].c / B[i + 1].o - 1;
  const cases: any[] = [];
  for (const g of allSignals(B)) if (usable(g.i)) cases.push({ k: "signal:" + g.name, d: B[g.i].d });
  for (const e of scan(B).events) {
    if (!usable(e.at)) continue;
    const sim = e.side === "up" ? simulate(B, e.at, e.stop) : null, hit = follow(B, e, e.at + 60), px = B[e.at].c;
    // Benchmark: the same percentage stop and targets from five random days in the same stock.
    const ref = [];
    for (let t = 0; t < 50 && ref.length < 5; t++) {
      const i = 210 + Math.floor(rnd() * (n - 272)); if (!usable(i)) continue;
      const f = B[i].c / px, h = follow(B, { at: i, side: e.side, stop: e.stop * f, targets: [e.targets[0] * f, e.targets[1] * f] }, i + 60);
      ref.push([+h.hit1, +h.hit2]);
    }
    cases.push({ k: e.name, side: e.side, d: B[e.at].d, ret: sim?.ret, r: sim?.r, r60: B[e.at + 60].c / B[e.at + 1].o - 1, h1: +hit.hit1, h2: +hit.hit2, st: +hit.stopped, ref });
  }
  stocks.push({ fwd, cases });
}
const byDay: Record<string, [number, number]> = {};
for (const s of stocks) for (const [d, x] of Object.entries(s.fwd)) { const b = (byDay[d] ??= [0, 0]); b[0] += x; b[1]++; }
const all = stocks.flatMap(s => s.cases), names = [...new Set(all.map(c => c.k))].sort();
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length, round = (x: number, d = 0) => +x.toFixed(d), share = (a: number[]) => round(100 * mean(a));
const patterns: Record<string, any> = {};
for (const name of names) {
  const c = all.filter(x => x.k === name);
  if (name.startsWith("signal:")) { console.log(name, c.length); continue; } // compare with the counts in record.json
  const up = c[0].side === "up", excess60 = round(100 * mean(c.map(x => x.r60 - byDay[x.d][0] / byDay[x.d][1])), 1);
  const ref = c.flatMap(x => x.ref);
  patterns[name] = {
    n: c.length, side: c[0].side, hit1: share(c.map(x => x.h1)), hit2: share(c.map(x => x.h2)), stopped: share(c.map(x => x.st)),
    randomHit1: share(ref.map(x => x[0])), randomHit2: share(ref.map(x => x[1])), excess60,
    ...(up ? { win: share(c.map(x => +(x.ret > 0))), avg: round(100 * mean(c.map(x => x.ret)), 1), r: round(mean(c.map(x => x.r)), 2) } : {}),
  };
}
console.table(patterns);
const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));
record.patterns = { stocks: stocks.length, asOf: Object.keys(byDay).sort().at(-1), records: patterns };
fs.writeFileSync(RECORD, JSON.stringify(record, null, 1));
