// Backtests the RSI study with the dashboard's own code and writes it to "rsi" in lib/record.json, for daily (60 days) and weekly (26 weeks) charts.
// Usage: npx tsx research/rsi.ts <folder of Yahoo files from universe.py>
import { rsi } from "../lib/engine/indicators";
import { divergences, rsiEvents, HOLD, WAIT } from "../lib/engine/rsi";
import { follow } from "../lib/engine/shapes";
import { stocks, study, save, round, share, FRAMES } from "./common";
const all = stocks(process.argv[2]), out: Record<string, any> = { stocks: all.length, asOf: study(all, "daily").asOf };
type Case = { k: string; at: [number, number]; trig?: { h1: number; h2: number; ref: number[][] } };
for (const tf of ["daily", "weekly"] as const) {
  const s = study(all, tf), H = FRAMES[tf].ahead, divs: Case[] = [], events: Case[] = []; let first = 0, held = 0;
  s.bars.forEach((B, k) => {
    const r = rsi(B.map(b => b.c));
    for (const e of rsiEvents(r)) if (s.usable(k, e.i)) events.push({ k: e.name, at: [k, e.i] });
    for (const x of divergences(B, r)) {
      // Divergences look back up to 60 bars. Leave room for the wait and the bars after it.
      if (x.seen == null || !s.usable(k, x.seen, 70) || x.seen + WAIT + H + 1 >= B.length) continue;
      const c: Case = { k: x.kind, at: [k, x.seen] };
      if (x.triggered != null && s.usable(k, x.triggered)) {
        const hit = follow(B, { at: x.triggered, side: x.side, stop: x.stop, targets: x.targets }, x.triggered + H);
        c.trig = { h1: +hit.hit1, h2: +hit.hit2, ref: s.random(k, x.triggered, x) };
      }
      divs.push(c);
    }
    // Every seventh bar as if it were today: does a divergence that starts there last?
    for (let i = FRAMES[tf].first; i + HOLD < B.length; i += 7) {
      const from = Math.max(0, i - 130), now = divergences(B.slice(from, i + 1), r.slice(from, i + 1)).filter(d => d.b.i === i - from); if (!now.length) continue;
      first++; held += +divergences(B.slice(from, i + HOLD + 1), r.slice(from, i + HOLD + 1)).some(d => d.b.i === i - from && d.kind === now[0].kind && d.seen != null);
    }
  });
  const group = (a: Case[]) => [...new Set(a.map(c => c.k))].sort().map(k => [k, a.filter(c => c.k === k)] as const);
  out[tf] = {
    held: round((100 * held) / first),
    divergences: Object.fromEntries(group(divs).map(([k, c]) => {
      const t = c.flatMap(x => x.trig ?? []), ref = t.flatMap(x => x.ref);
      return [k, { n: c.length, triggered: round((100 * t.length) / c.length), hit1: share(t.map(x => x.h1)), hit2: share(t.map(x => x.h2)), randomHit1: share(ref.map(x => x[0])), randomHit2: share(ref.map(x => x[1])), ...s.excess(c.map(x => x.at)) }];
    })),
    events: Object.fromEntries(group(events).map(([k, c]) => [k, { n: c.length, ...s.excess(c.map(x => x.at)) }])),
  };
  console.log(tf, "held", out[tf].held, "of", first); console.table(out[tf].divergences); console.table(out[tf].events);
}
save("rsi", out);
