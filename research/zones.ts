// Backtests the support and resistance zones, the events at them and the swing order, and writes them to "zones" in lib/record.json.
// "hold": nearest zone on every 20th bar. Once price reached it, did price move 2 ATR away before a close beyond its far side? "events" and "order": did price go
// 2 ATR the expected way before 2 ATR the other way? Both within 60 bars (26 on weekly charts), against random days in the same stock with the same distances.
// "hold" uses the closer spacing of the charts, and "events" the wider one the events are found with.
// Zones use every turn since the first usable price, the default on the page. The days tested are those of the last ten years.
// Usage: npx tsx research/zones.ts <folder of price files> [daily or weekly, to run the two at the same time]
import { Bar, atrSeries } from "../lib/engine/indicators";
import { pivots } from "../lib/engine/elliott";
import { zonesFrom, zoneEvents, structure, flipped, CHART, DAILY_ZONES, WEEKLY_ZONES } from "../lib/engine/zones";
import { stories, study, save, share, recorded, FRAMES } from "./common";
const only = process.argv[3], AWAY = 2;
/** 1 if price touched `good` first, 0 if it touched `bad` first, null if neither. If one bar touches both, bad counts. */
function race(B: Bar[], i: number, H: number, up: boolean, dist: number): number | null {
  const good = B[i].c * (up ? 1 + dist : 1 / (1 + dist)), bad = B[i].c * (up ? 1 / (1 + dist) : 1 + dist);
  for (let j = i + 1; j <= i + H; j++) { if (up ? B[j].l <= bad : B[j].h >= bad) return 0; if (up ? B[j].h >= good : B[j].l <= good) return 1; }
  return null;
}
/** near and far: the zone's edges over the close on bar i. dist: 2 ATR as a share of price. reached is false if price never got there. */
function hold(B: Bar[], i: number, H: number, up: boolean, near: number, far: number, dist: number): { reached: boolean; held: number | null } {
  const N = B[i].c * near, F = B[i].c * far, goal = N * (up ? 1 + dist : 1 / (1 + dist)); let reached = false;
  for (let j = i + 1; j <= i + H; j++) {
    if (!reached) { if (up ? B[j].l <= N : B[j].h >= N) reached = true; else continue; if (up ? B[j].c < F : B[j].c > F) return { reached, held: 0 }; continue; }
    if (up ? B[j].h >= goal : B[j].l <= goal) return { reached, held: 1 };
    if (up ? B[j].c < F : B[j].c > F) return { reached, held: 0 };
  }
  return { reached, held: null };
}
const settled = (a: (number | null)[]) => a.filter((x): x is number => x != null);
for (const tf of ["daily", "weekly"] as const) {
  if (only && only !== tf) continue;
  const { ahead: H, first } = FRAMES[tf], scale = { ...(tf === "daily" ? DAILY_ZONES : WEEKLY_ZONES), window: Infinity }, days: Bar[][] = [], long: Bar[][] = [];
  for (const { D, W, full, older } of stories(process.argv[2])) if ((tf === "daily" ? D : W).length > first + H + 2) { days.push(D); long.push(tf === "daily" ? [...older, ...D] : full); }
  const s = study(days, tf); if (s.bars.length !== long.length) throw new Error("The two histories do not line up");
  type Case = { name: string; at: [number, number]; right: number | null; ref: (number | null)[]; d: string };
  const cases: Case[] = [], holds: { side: string; n: number; flip: boolean; d: string; got: ReturnType<typeof hold>; ref: ReturnType<typeof hold>[] }[] = [];
  s.bars.forEach((B, k) => {
    // Bar i of the last ten years is bar i + off of the full history.
    const F = long[k], off = F.length - B.length, P = pivots(F, scale.swing).map(p => ({ ...p, i: p.i - off, seen: p.seen - off })), atr = atrSeries(F).slice(off);
    const add = (name: string, i: number, up: boolean) => { const dist = (AWAY * atr[i]) / B[i].c; cases.push({ name, at: [k, i], d: B[i].d, right: race(B, i, H, up, dist), ref: s.days(k).map(z => race(B, z, H, up, dist)) }); };
    for (const e of zoneEvents(F, scale, first + off)) if (s.usable(k, e.i - off)) add(e.name, e.i - off, e.side === "up");
    for (let i = first + (k % 20); i + H + 1 < B.length; i += 20) {
      if (!s.usable(k, i)) continue;
      const seen = P.filter(p => p.seen <= i), c = B[i].c, dist = (AWAY * atr[i]) / c, st = structure(seen, c);
      if (st && st.state !== "mixed") add(`${st.state === "up" ? "Higher" : "Lower"} highs and lows${st.broken ? ", broken" : ""}`, i, (st.state === "up") !== st.broken);
      const Z = zonesFrom(seen.filter(p => p.i > i - scale.window), dist / AWAY, scale, CHART.apart), many = Z.filter(z => z.touches.length > 1);
      for (const [side, z] of [["support", many.findLast(z => z.hi < c)], ["resistance", many.find(z => z.lo > c)], ["single support", Z.findLast(z => z.hi < c && z.touches.length === 1)], ["single resistance", Z.find(z => z.lo > c && z.touches.length === 1)]] as const) {
        if (!z) continue; const up = side.endsWith("support"), near = (up ? z.hi : z.lo) / c, far = (up ? z.lo : z.hi) / c;
        holds.push({ side, n: z.touches.length, flip: flipped(z), d: B[i].d, got: hold(B, i, H, up, near, far, dist), ref: s.days(k).map(x => hold(B, x, H, up, near, far, dist)) });
      }
    }
  });
  const holdRow = (c: typeof holds) => { const got = settled(c.map(x => x.got.held)), ref = settled(c.flatMap(x => x.ref.map(r => r.held))); return { n: got.length, reached: share(c.map(x => +x.got.reached)), held: share(got), random: share(ref) }; };
  const H2: Record<string, any> = {};
  for (const side of ["support", "resistance"]) { const c = holds.filter(x => x.side === side); H2[side] = holdRow(c); for (const [n, f] of [["2", (x: any) => x.n === 2], ["3", (x: any) => x.n === 3], ["4+", (x: any) => x.n > 3], ["both roles", (x: any) => x.flip], ["one role", (x: any) => !x.flip], ["to 2021", (x: any) => x.d < "2022"], ["from 2022", (x: any) => x.d >= "2022"]] as const) H2[`${side} ${n}`] = holdRow(c.filter(f)); H2[`single ${side}`] = holdRow(holds.filter(x => x.side === `single ${side}`)); }
  const row = (c: Case[]) => { const got = settled(c.map(x => x.right)); return { n: got.length, right: share(got), random: share(settled(c.flatMap(x => x.ref))), ...s.excess(c.map(x => x.at)) }; };
  const T: Record<string, any> = {}, halves: Record<string, any> = {};
  for (const name of [...new Set(cases.map(c => c.name))].sort()) { const c = cases.filter(x => x.name === name); T[name] = row(c); halves[name] = { early: row(c.filter(x => x.d < "2022")), late: row(c.filter(x => x.d >= "2022")) }; }
  console.log(tf, s.bars.length); console.table(H2); console.table(T);
  console.table(Object.fromEntries(Object.entries(halves).map(([k, v]) => [k, { early: v.early.right - v.early.random, late: v.late.right - v.late.random, exEarly: v.early.excess, exLate: v.late.excess }])));
  save("zones", { ...recorded("zones"), [tf]: { stocks: s.bars.length, asOf: s.asOf, hold: { support: H2.support, resistance: H2.resistance }, events: T } });
}
