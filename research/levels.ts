// Backtests the summary card's levels with the dashboard's own code and writes them to "levels" in lib/record.json.
// "confirmed": closes above the confirmation level, followed for 60 days. "support": the level seen on every 20th day.
// "ema200": the move over the 60 days after those closes against the average stock, with price above or below the 200-day EMA.
// Prints the same tables with no room (the rule before 27 Dec 2026) and with 2 ATRs, for all years and in two halves.
// Usage: npx tsx research/levels.ts <folder of Yahoo files from universe.py>
import { Bar, atrSeries, emaLine } from "../lib/engine/indicators";
import { pivots } from "../lib/engine/elliott";
import { cardLevels, zoneLevels, LEVEL_SWING, ROOM } from "../lib/engine/levels";
import { zonesFrom, listed, DAILY_ZONES } from "../lib/engine/zones";
import { stocks, study, save, mean, round, share, FRAMES } from "./common";
const all = stocks(process.argv[2]), s = study(all, "daily"), { ahead: H, first } = FRAMES.daily;
/** Buy the next open, leave at the stop or target 1, or after 60 days. 0.3% cost. If one bar touches both, the stop counts. */
function trade(B: Bar[], i: number, stop: number, target: number) {
  const e = B[i + 1].o; let x = B[i + H].c, hit = 0, stopped = 0;
  for (let j = i + 1; j <= i + H; j++) {
    if (B[j].l <= stop) { x = Math.min(B[j].o, stop); stopped = 1; break; }
    if (B[j].h >= target) { x = Math.max(B[j].o, target); hit = 1; break; }
  }
  return { hit, stopped, ret: 100 * (x / e - 1 - 0.003) };
}
/** First of the next n closes below a level, or 0. */
const broken = (B: Bar[], i: number, level: number, n: number) => { for (let j = i + 1; j <= i + n; j++) if (B[j].c < level) return j; return 0; };
type Trade = ReturnType<typeof trade>;
type Up = Trade & { d: string; above: boolean; at: [number, number]; risk: number; rr: number; ref: Trade[] };
type Down = { d: string; tight: boolean; in5: number; in20: number; random20: number[]; brk: [number, number] | null; back: number };
const ups: Record<number, Up[]> = { 0: [], [ROOM]: [], 2: [] }, downs: Record<number, Down[]> = { 0: [], [ROOM]: [], 2: [] }, rooms = Object.keys(ups).map(Number);
s.bars.forEach((B, k) => {
  const long = emaLine(B.map(b => b.c), 200), P = pivots(B, LEVEL_SWING), atr = atrSeries(B), ZP = pivots(B, DAILY_ZONES.swing), seen: typeof P = []; let known = 0, last = -H;
  for (let i = first; i + H + 1 < B.length; i++) {
    const p = i - 1; while (known < P.length && P[known].seen <= p) known++;
    while (seen.length < ZP.length && ZP[seen.length].seen <= p) seen.push(ZP[seen.length]);
    if (!s.usable(k, i)) continue;
    const price = B[p].c, turns = seen.filter(x => x.i > p - DAILY_ZONES.window), highs = seen.filter(x => x.t === "H").map(x => x.p), bands = listed(zonesFrom(turns, atr[p] / price, DAILY_ZONES), price, ROOM * atr[p]);
    const at = (room: number) => zoneLevels(price, atr[p], bands, cardLevels(B, P.slice(Math.max(0, known - 30), known), atr[p], p, room), highs, room), { trigger } = at(ROOM);
    // The levels are those shown the evening before the close above confirmation.
    if (B[i].c > trigger && B[p].c <= trigger && i - last >= H) {
      last = i; const ref = s.days(k);
      for (const room of rooms) {
        const l = at(room), t = l.targets[0];
        ups[room].push({ d: B[i].d, above: price > long[p], at: [k, i], ...trade(B, i, l.stop, t), risk: 100 * (1 - l.stop / trigger), rr: (t - trigger) / (trigger - l.stop), ref: ref.map(z => trade(B, z, l.stop * B[z].c / B[i].c, t * B[z].c / B[i].c)) });
      }
    }
    if (i % 20 === k % 20) {
      const ref = s.days(k), tight = B[p].c - at(0).support < atr[p];
      for (const room of rooms) {
        const v = at(room).support, b = broken(B, p, v, H);
        downs[room].push({ d: B[p].d, tight, in5: +!!broken(B, p, v, 5), in20: +!!broken(B, p, v, 20), random20: ref.map(z => +!!broken(B, z, v / B[p].c * B[z].c, 20)),
          brk: b && s.usable(k, b) ? [k, b] : null, back: +B.slice(b + 1, b + 11).some(x => x.c > v) });
      }
    }
  }
});
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
const confirmed = (c: Up[]) => { const r = c.flatMap(x => x.ref); return {
  n: c.length, hit1: share(c.map(x => x.hit)), randomHit1: share(r.map(x => x.hit)), stopped: share(c.map(x => x.stopped)), randomStopped: share(r.map(x => x.stopped)),
  avg: round(mean(c.map(x => x.ret)), 1), randomAvg: round(mean(r.map(x => x.ret)), 1), risk: round(mean(c.map(x => x.risk)), 1), rr: round(middle(c.map(x => x.rr)), 2), ...s.excess(c.map(x => x.at)) }; };
const support = (c: Down[]) => { const b = c.filter(x => x.brk), t = c.filter(x => x.tight); return {
  n: c.length, in5: share(c.map(x => x.in5)), in20: share(c.map(x => x.in20)), random20: share(c.flatMap(x => x.random20)), tight: share(c.map(x => +x.tight)), tightIn5: share(t.map(x => x.in5)),
  breaks: b.length, back10: share(b.map(x => x.back)), ...s.excess(b.map(x => x.brk!)) }; };
for (const [name, ok] of [["all years", () => true], ["to 2021", d => d < "2022"], ["from 2022", d => d >= "2022"]] as [string, (d: string) => boolean][]) {
  console.log(name);
  console.table(Object.fromEntries(rooms.map(r => [`${r} ATR`, confirmed(ups[r].filter(x => ok(x.d)))])));
  console.table(Object.fromEntries(rooms.map(r => [`${r} ATR`, support(downs[r].filter(x => ok(x.d)))])));
}
save("levels", { stocks: s.bars.length, asOf: s.asOf, room: ROOM, confirmed: confirmed(ups[ROOM]), support: support(downs[ROOM]), ema200: { above: s.excess(ups[ROOM].filter(x => x.above).map(x => x.at)), below: s.excess(ups[ROOM].filter(x => !x.above).map(x => x.at)) } });
