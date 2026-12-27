// Backtests the RSI study with the dashboard's own code and writes it to "rsi" in lib/record.json.
// Usage: npx tsx research/rsi.ts <folder of Yahoo files from download.py>
import fs from "node:fs";
import { Bar, rsi } from "../lib/engine/indicators";
import { divergences, rsiEvents } from "../lib/engine/rsi";
import { follow } from "../lib/engine/shapes";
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
type Case = { k: string; d: string; r60: number; trig?: { h1: number; h2: number; ref: number[][] } | null };
const fwd: Record<string, [number, number]> = {}, divs: Case[] = [], events: Case[] = []; let stocks = 0;
for (const file of fs.readdirSync(dir).filter(f => f.endsWith(".json") && !f.startsWith("^")).sort()) {
  let B: Bar[]; try { B = load(`${dir}/${file}`); } catch { continue; }
  if (B.length <= 300) continue;
  stocks++;
  // Same exclusions as backtest.py: no 35% one-day jump from 30 bars before to 60 after. Divergences look back further, so 70 there.
  const n = B.length, bad = [0]; for (let i = 1; i < n; i++) bad[i] = bad[i - 1] + (Math.abs(B[i].c / B[i - 1].c - 1) > 0.35 ? 1 : 0);
  const usable = (i: number, back = 30) => i >= 210 && i + 61 < n && bad[i + 60] === bad[Math.max(i - back, 0)];
  const r60 = (i: number) => B[i + 60].c / B[i + 1].o - 1, r = rsi(B.map(b => b.c));
  for (let i = 210; i + 61 < n; i++) if (usable(i)) { const b = (fwd[B[i].d] ??= [0, 0]); b[0] += r60(i); b[1]++; }
  for (const e of rsiEvents(r)) if (usable(e.i)) events.push({ k: e.name, d: B[e.i].d, r60: r60(e.i) });
  for (const x of divergences(B, r)) {
    if (x.seen == null || !usable(x.seen, 70) || x.seen + 101 >= n) continue; // leave room for the 40-bar wait and 60 bars after it
    let trig: Case["trig"] = null;
    if (x.triggered != null && usable(x.triggered)) {
      const i0 = x.triggered, hit = follow(B, { at: i0, side: x.side, stop: x.stop, targets: x.targets }, i0 + 60), ref: number[][] = [];
      // Benchmark: the same percentage stop and targets from five random days in the same stock.
      for (let t = 0; t < 50 && ref.length < 5; t++) {
        const i = 210 + Math.floor(rnd() * (n - 272)); if (!usable(i)) continue;
        const f = B[i].c / B[i0].c, h = follow(B, { at: i, side: x.side, stop: x.stop * f, targets: [x.targets[0] * f, x.targets[1] * f] }, i + 60);
        ref.push([+h.hit1, +h.hit2]);
      }
      trig = { h1: +hit.hit1, h2: +hit.hit2, ref };
    }
    divs.push({ k: x.kind, d: B[x.seen].d, r60: r60(x.seen), trig });
  }
}
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length, round = (x: number, d = 0) => +x.toFixed(d), share = (a: number[]) => round(100 * mean(a));
/** Move over 60 days minus the average stock on the same day, with a standard error clustered by quarter because 60-day windows overlap. */
function excess(c: Case[]) {
  const x = c.map(y => 100 * (y.r60 - fwd[y.d][0] / fwd[y.d][1])), m = mean(x), by: Record<string, number> = {};
  c.forEach((y, k) => { const q = y.d.slice(0, 4) + Math.floor((+y.d.slice(5, 7) - 1) / 3); by[q] = (by[q] ?? 0) + x[k] - m; });
  return { excess60: round(m, 1), se: round(Math.sqrt(Object.values(by).reduce((s, v) => s + v * v, 0)) / x.length, 2) };
}
const group = (a: Case[]) => [...new Set(a.map(c => c.k))].sort().map(k => [k, a.filter(c => c.k === k)] as const);
const out = {
  stocks, asOf: Object.keys(fwd).sort().at(-1),
  divergences: Object.fromEntries(group(divs).map(([k, c]) => {
    const t = c.flatMap(x => x.trig ?? []), ref = t.flatMap(x => x.ref);
    return [k, { n: c.length, triggered: round((100 * t.length) / c.length), hit1: share(t.map(x => x.h1)), hit2: share(t.map(x => x.h2)), randomHit1: share(ref.map(x => x[0])), randomHit2: share(ref.map(x => x[1])), ...excess(c) }];
  })),
  events: Object.fromEntries(group(events).map(([k, c]) => [k, { n: c.length, ...excess(c) }])),
};
console.log(stocks, out.asOf); console.table(out.divergences); console.table(out.events);
const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));
record.rsi = out;
fs.writeFileSync(RECORD, JSON.stringify(record, null, 1));
