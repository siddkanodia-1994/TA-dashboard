import assert from "node:assert/strict";
import { test } from "node:test";
import { Bar, rsi, sma } from "../lib/engine/indicators";
import { pivots, elliott } from "../lib/engine/elliott";
import { demark } from "../lib/engine/demark";
import { adjust } from "../lib/data";
import { scan, follow, chartPatterns, DAILY, WEEKLY } from "../lib/engine/shapes";
import { allSignals, analyze, simulate } from "../lib/analyze";

const randomWalk = (seed: number) => {
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, out: Bar[] = []; let p = 100;
  for (let i = 0; i < 1500; i++) {
    const o = p * (1 + (rnd() - 0.5) * 0.01), c = o * (1 + (rnd() - 0.49) * 0.045);
    out.push({ d: new Date(Date.UTC(2020, 0, 1) + i * 864e5).toISOString().slice(0, 10), o, c, h: Math.max(o, c) * (1 + rnd() * 0.012), l: Math.min(o, c) * (1 - rnd() * 0.012), v: 1e5 * (0.3 + rnd() * 3) });
    p = c;
  }
  return out;
};
const series = randomWalk(11), walks = [11, 23, 37, 41, 59, 73].map(randomWalk);
test("basic indicators", () => {
  assert.equal(sma([1, 2, 3, 4], 2)[3], 3.5);
  assert.equal(rsi(Array.from({ length: 30 }, (_, i) => i)).at(-1), 100);
});
test("no look-ahead: a signal does not change when later bars arrive", () => {
  const full = allSignals(series);
  for (const cut of [500, 800, 1100, 1400]) {
    const then = allSignals(series.slice(0, cut)).map(s => `${s.name}|${s.i}`).sort();
    const now = full.filter(s => s.i < cut).map(s => `${s.name}|${s.i}`).sort();
    assert.deepEqual(then, now);
  }
});
test("pivots are stamped after the extreme", () => assert.ok(pivots(series, 0.1).every(q => q.seen > q.i)));
test("downtrend produces a DeMark buy 9", () => {
  const down = Array.from({ length: 30 }, (_, i) => ({ d: String(i), o: 100 - i, h: 101 - i, l: 99 - i, c: 100 - i, v: 1 }));
  assert.ok(demark(down).events.some(e => e.name === "DeMark buy 9"));
});
test("counts obey wave rules", () => {
  for (const c of elliott(series, 0.1)) {
    const v = c.points.map(x => x.p * (c.points[1].p > c.points[0].p ? 1 : -1));
    assert.ok(v[2] > v[0]);
    if (v.length > 4) assert.ok(v[4] > v[1]);
  }
});
test("unadjusted 1:1 bonus is detected", () => {
  const b = series.slice(0, 50).map(x => ({ ...x }));
  for (let i = 25; i < 50; i++) { b[i].o /= 2; b[i].h /= 2; b[i].l /= 2; b[i].c /= 2; }
  b[25].o = b[24].c / 2;
  assert.equal(adjust(b).length, 1);
});
test("stop hit returns a loss of one risk unit plus cost", () => {
  const flat = Array.from({ length: 70 }, (_, i) => ({ d: String(i), o: 100, h: 101, l: i === 3 ? 80 : 99, c: 100, v: 1 }));
  const r = simulate(flat, 0, 90)!; assert.ok(r.ret < -0.09 && r.ret > -0.12);
});
test("full analysis runs", () => {
  const a = analyze({ symbol: "TEST.NS", name: "Test", bars: series, asOf: new Date().toISOString(), adjustments: [] });
  assert.ok(a.trigger > a.support && a.targets[1] > a.targets[0]);
});
test("no look-ahead: a chart pattern breakout does not change when later bars arrive", () => {
  for (const scale of [DAILY, WEEKLY]) {
    const id = (e: any) => JSON.stringify(e); let seen = 0;
    for (const w of walks) {
      const full = scan(w, scale).events; seen += full.length;
      for (let cut = 300; cut <= 1500; cut += 60) assert.deepEqual(scan(w.slice(0, cut), scale).events.map(id), full.filter(e => e.at < cut).map(id));
    }
    assert.ok(seen >= 20, `only ${seen} patterns to compare`);
  }
});
test("pattern targets are 62% and 100% of the height, and the stop is on the other side", () => {
  for (const e of walks.flatMap(w => scan(w).events)) {
    const d = e.side === "up" ? 1 : -1;
    assert.ok(Math.abs(e.targets[0] - (e.level + d * 0.62 * e.height)) < 1e-9 && Math.abs(e.targets[1] - (e.level + d * e.height)) < 1e-9);
    assert.ok((e.level - e.stop) * d > 0, e.name);
  }
});
// Straight moves between turning points, with quiet volume except on the last bar.
const path = (turns: [number, number][]) => {
  const out: Bar[] = [];
  for (let k = 1; k < turns.length; k++) for (let i = turns[k - 1][0]; i < turns[k][0]; i++) {
    const c = turns[k - 1][1] + ((turns[k][1] - turns[k - 1][1]) * (i - turns[k - 1][0])) / (turns[k][0] - turns[k - 1][0]);
    out.push({ d: new Date(Date.UTC(2020, 0, 1) + i * 864e5).toISOString().slice(0, 10), o: c, c, h: c * 1.002, l: c * 0.998, v: 1000 });
  }
  return out;
};
test("double bottom is forming, then confirmed on volume, then dropped once stopped", () => {
  const B = path([[0, 100], [230, 130], [260, 100], [280, 115], [300, 101], [313, 114], [314, 114]]);
  const f = chartPatterns(B).find(p => p.name === "Double bottom")!;
  assert.equal(f.stage, "forming"); assert.ok(Math.abs(f.level - 115 * 1.002) < 0.01);
  const bar = (c: number, v: number) => ({ d: "2021-01-01", o: c, c, h: c * 1.002, l: c * 0.998, v });
  const won = [...B, bar(117, 3000)];
  assert.equal(chartPatterns(won).find(p => p.name === "Double bottom")!.stage, "confirmed");
  assert.ok(!chartPatterns([...B, bar(117, 1000)]).some(p => p.name === "Double bottom"));
  assert.ok(!chartPatterns([...won, bar(95, 1000)]).some(p => p.name === "Double bottom"));
});
test("a bar that touches both stop and target counts as stopped", () => {
  const bar = { d: "x", o: 100, h: 120, l: 80, c: 100, v: 1 };
  assert.deepEqual(follow([bar, bar], { at: 0, side: "up", stop: 90, targets: [105, 110] }), { hit1: false, hit2: false, stopped: true });
});
