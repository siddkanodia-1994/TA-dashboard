import assert from "node:assert/strict";
import { test } from "node:test";
import { adx, adxSeries, cmf, cmfSeries, bollinger, weekly } from "../lib/engine/indicators";
import { indicatorPanel, rankOf, strength, weekFinished } from "../lib/panel";
import { Bar, rsi, sma } from "../lib/engine/indicators";
import { pivots, elliott } from "../lib/engine/elliott";
import { demark } from "../lib/engine/demark";
import { adjust } from "../lib/data";
import { allSignals, analyze, simulate } from "../lib/analyze";

let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const series: Bar[] = []; let p = 100;
for (let i = 0; i < 1500; i++) {
  const o = p * (1 + (rnd() - 0.5) * 0.01), c = o * (1 + (rnd() - 0.49) * 0.045);
  series.push({ d: new Date(Date.UTC(2020, 0, 1) + i * 864e5).toISOString().slice(0, 10), o, c, h: Math.max(o, c) * (1 + rnd() * 0.012), l: Math.min(o, c) * (1 - rnd() * 0.012), v: 1e5 * (0.3 + rnd() * 3) });
  p = c;
}
test("basic indicators", () => {
  assert.equal(sma([1, 2, 3, 4], 2)[3], 3.5);
  assert.equal(rsi(Array.from({ length: 30 }, (_, i) => i)).at(-1), 100);
});
test("indicator series end on the same values as the single readings", () => {
  const C = series.map(b => b.c), b = bollinger(C), n = C.length - 1, w = C.slice(-20), m = w.reduce((s, x) => s + x, 0) / 20;
  assert.ok(Math.abs(cmfSeries(series)[n] - cmf(series)) < 1e-9);
  assert.equal(adxSeries(series).value[n], adx(series));
  assert.ok(Math.abs(b.upper[n] - (m + 2 * Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / 20))) < 1e-6);
});
test("rank counts lower past readings and needs 100 of them", () => {
  assert.equal(rankOf([...Array.from({ length: 200 }, (_, i) => i), 49.5], 100), 0);
  assert.equal(rankOf([...Array.from({ length: 200 }, (_, i) => i), 149.5], 100), 50);
  assert.equal(rankOf([1, 2, 3], 100), null);
});
test("strength vs Nifty compares the same dates, and survives a missing or stale index", () => {
  const bars = series.slice(0, 100).map((b, i) => ({ ...b, c: i < 50 ? 100 : 120 })), index = bars.filter((_, i) => i % 7 !== 3).map((b, i) => ({ d: b.d, c: b.d < bars[50].d ? 1000 : 1100 }));
  const cell = strength(bars, index, 63, 500, 60, "3 months");
  assert.equal(cell.value, "+10.0 pts"); assert.equal(cell.tag, "Leading");
  assert.equal(strength(bars, null, 63, 500, 60, "3 months").tag, "No data");
  assert.equal(strength(bars, index.slice(0, 60), 63, 500, 60, "3 months").tag, "No data");
});
test("volume skips an unfinished day", () => {
  const bars = series.slice(0, 400).map(b => ({ ...b, v: 100 })), last = bars[399]; bars[398].v = 300; last.v = 5;
  const daily = (time: string) => indicatorPanel(bars, weekly(bars), `${last.d}T${time}:00Z`, null).groups.find(g => g.title === "Volume")!.rows[0].daily.value;
  assert.equal(daily("06:00"), "3.00×"); assert.equal(daily("10:00"), "0.05×");
});
test("panel has no broken numbers, for long and short histories", () => {
  for (const n of [60, 130, 300, 1500]) {
    const bars = series.slice(-n), text = JSON.stringify(indicatorPanel(bars, weekly(bars), "2024-02-08T10:00:00Z", bars.map(b => ({ d: b.d, c: 1000 }))));
    assert.ok(!/NaN|Infinity|undefined/.test(text) && !/\[null|,null[,\]]/.test(text), `${n} bars`);
  }
});
test("a week ends after Friday's close, or at the weekend when Friday is a holiday", () => {
  const thu = "2026-12-24", thuClose = "2026-12-24T10:00:00Z", at = (t: string) => Date.parse(t);
  assert.equal(weekFinished(thu, thuClose, at("2026-12-25T12:00:00Z")), false);
  assert.equal(weekFinished(thu, thuClose, at("2026-12-26T06:00:00Z")), true);
  assert.equal(weekFinished("2026-12-18", "2026-12-18T09:00:00Z", at("2026-12-18T09:00:00Z")), false);
  assert.equal(weekFinished("2026-12-18", "2026-12-18T10:00:00Z", at("2026-12-18T10:00:00Z")), true);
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
