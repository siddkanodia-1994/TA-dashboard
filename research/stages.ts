// Backtests the stages of a chart pattern and writes them to "stages" in lib/record.json.
// "forming": on every 60th day (13th week), did the patterns then forming break out before their stop? "slipped": from the first close back past the breakout level,
// was target 1 still reached before the stop? Both against random days in the same stock with the same distances. research/patterns.ts tests the breakouts themselves.
// Usage: npx tsx research/stages.ts <folder of price files> [daily or weekly, to run the two at the same time]
import { Bar } from "../lib/engine/indicators";
import { scan, follow, chartPatterns, slipBack, DAILY, WEEKLY } from "../lib/engine/shapes";
import { stocks, study, save, share, recorded, FRAMES } from "./common";
const all = stocks(process.argv[2]), only = process.argv[3], BACK = 700;
/** 1 if price closed beyond the level within H bars before touching the stop, otherwise 0. */
function breaks(B: Bar[], i: number, H: number, up: boolean, level: number, stop: number): number {
  for (let j = i + 1; j <= i + H; j++) { if (up ? B[j].c > level : B[j].c < level) return 1; if (up ? B[j].l < stop : B[j].h > stop) return 0; }
  return 0;
}
for (const tf of ["daily", "weekly"] as const) {
  if (only && only !== tf) continue;
  const s = study(all, tf), { ahead: H, first } = FRAMES[tf], step = tf === "daily" ? 60 : 13, scale = tf === "daily" ? DAILY : WEEKLY;
  const seen: { name: string; got: number; ref: number[] }[] = [], slips: { got: number; ref: number[]; at: [number, number]; up: boolean }[] = [];
  s.bars.forEach((B, k) => {
    for (let i = first + (k % step); i + H + 1 < B.length; i += step) {
      if (!s.usable(k, i)) continue;
      for (const f of chartPatterns(B.slice(Math.max(0, i + 1 - BACK), i + 1), scale)) {
        if (f.stage !== "forming") continue; const up = f.side === "up", level = f.level / B[i].c, stop = f.stop / B[i].c;
        seen.push({ name: f.name, got: breaks(B, i, H, up, f.level, f.stop), ref: s.days(k).map(z => breaks(B, z, H, up, level * B[z].c, stop * B[z].c)) });
      }
    }
    for (const e of scan(B, scale).events) {
      const j = slipBack(B, e); if (j == null || !s.usable(k, j)) continue;
      slips.push({ got: +follow(B, { ...e, at: j }, j + H).hit1, ref: s.random(k, j, e).map(x => x[0]), at: [k, j], up: e.side === "up" });
    }
  });
  const row = (c: typeof seen) => ({ n: c.length, broke: share(c.map(x => x.got)), random: share(c.flatMap(x => x.ref)) });
  const forming = Object.fromEntries([...new Set(seen.map(x => x.name))].sort().map(name => [name, row(seen.filter(x => x.name === name))]));
  const slipped = Object.fromEntries([["up", true], ["down", false]].map(([side, up]) => { const c = slips.filter(x => x.up === up); return [side, { n: c.length, hit1: share(c.map(x => x.got)), random: share(c.flatMap(x => x.ref)), ...s.excess(c.map(x => x.at)) }]; }));
  console.log(tf, s.bars.length, "forming"); console.table({ ...forming, all: row(seen) }); console.log("slipped back"); console.table(slipped);
  save("stages", { ...recorded("stages"), [tf]: { stocks: s.bars.length, asOf: s.asOf, forming, slipped } });
}
