// Builds the draft wave 3 list. Share counts come from Yahoo, corrected for splits and bonuses after the report date.
// Usage: npx tsx research/wave3.ts <folder of Yahoo files from download.py>. Writes lib/wave3.json.
import fs from "node:fs";
import { Bar } from "../lib/engine/indicators";
import { adjust } from "../lib/data";
import { scan, Company } from "../lib/wave3";
const dir = process.argv[2], UA = { "User-Agent": "Mozilla/5.0" }; if (!dir) throw new Error("Give the data folder");
async function json(url: string) {
  for (let k = 0; ; k++) {
    try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) }); if (r.ok) return r.json(); throw new Error(String(r.status)); }
    catch (e) { if (k === 3) throw e; await new Promise(r => setTimeout(r, 1500 * (k + 1))); }
  }
}
async function shares(symbol: string): Promise<number | null> {
  const types = ["quarterlyOrdinarySharesNumber", "annualOrdinarySharesNumber"], now = Math.floor(Date.now() / 1000), id = encodeURIComponent(symbol);
  const j = await json(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${id}?type=${types}&period1=${now - 3 * 31557600}&period2=${now}`);
  const all = j.timeseries.result.flatMap((r: any) => r[r.meta.type[0]] ?? []).filter(Boolean).sort((a: any, b: any) => a.asOfDate.localeCompare(b.asOfDate)), last = all.at(-1);
  if (!last) return null;
  const c = await json(`https://query1.finance.yahoo.com/v8/finance/chart/${id}?range=2y&interval=1d&events=split`);
  const splits = Object.values(c.chart.result[0].events?.splits ?? {}) as { date: number; numerator: number; denominator: number }[];
  return splits.filter(s => s.date * 1000 > Date.parse(last.asOfDate)).reduce((n, s) => (n * s.numerator) / s.denominator, last.reportedValue.raw);
}
const files = fs.readdirSync(dir).filter(f => f.endsWith(".json") && !f.startsWith("^")).sort(), items: { company: Company; bars: Bar[]; adjustments: string[] }[] = [];
let failed = 0;
async function main() {
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let f = files.shift(); f; f = files.shift()) {
    const res = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")).chart.result?.[0], q = res?.indicators.quote[0], bars: Bar[] = [];
    res?.timestamp?.forEach((t: number, k: number) => {
      const o = q.open[k], h = q.high[k], l = q.low[k], c = q.close[k], v = q.volume[k];
      if (o > 0 && h > 0 && l > 0 && c > 0 && v) bars.push({ d: new Date((t + 19800) * 1000).toISOString().slice(0, 10), o, h, l, c, v });
    });
    if (!bars.length) continue;
    const adjustments = adjust(bars);
    const symbol = res.meta.symbol as string, n = await shares(symbol).catch(() => { failed++; return null; });
    items.push({ company: { symbol, name: res.meta.longName || res.meta.shortName || symbol, shares: n }, bars, adjustments });
  }
}));
const list = scan(items.sort((a, b) => a.company.symbol.localeCompare(b.company.symbol)));
fs.writeFileSync(new URL("../lib/wave3.json", import.meta.url), JSON.stringify(list) + "\n");
console.log(list.asOf, list.scanned, "scanned,", list.rows.length, "listed,", items.filter(x => x.company.shares == null).length, "without share count,", failed, "failed requests");
}
main();
