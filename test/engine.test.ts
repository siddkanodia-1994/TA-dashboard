import assert from "node:assert/strict";
import { test } from "node:test";
import { emaLine, adx, adxSeries, cmf, cmfSeries, bollinger, weekly, monthly, supertrend, ichimoku } from "../lib/engine/indicators";
import { indicatorPanel, rankOf, strength, weekFinished, sessionOpen } from "../lib/panel";
import { Bar, rsi, sma, atrSeries } from "../lib/engine/indicators";
import { Pivot, pivots, elliott, wave12, splitsInto } from "../lib/engine/elliott";
import { supports } from "../lib/engine/support";
import { cardLevels, holdSupport, lastFall, levelHistory, levelsNow, pastHighs, withNearest, type Level } from "../lib/engine/levels";
import { flatKind, triangleKind, diagonalKind, truncated, tripleThree, extended } from "../lib/engine/forms";
import { dailyReading, nestDaily } from "../lib/engine/nesting";
import { bigPicture, majorTurn, wave5Targets } from "../lib/engine/bigpicture";
import { explainBig } from "../lib/explain";
import { fullDaily } from "../lib/full-chart";
import { barsIn, biggerLines, closeScale, drawnZones, fillHeight, HEIGHT, levelsChart, offered, roomBelow, scaleBelow, tallLimits, tallPixels } from "../lib/levels-chart";
import { bigPullback, countPullback, pullbackZone } from "../lib/engine/pullback";
import { bigCorrection, correction, CORRECTION_SWINGS } from "../lib/engine/correction";
import { setups, pickRows, read, collect, targetMove, sortLines, FRESH } from "../lib/wave3";
import { demark, demarkPlan, followPlan, lastThirteen } from "../lib/engine/demark";
import { adjust, eras, misscaled, toBars } from "../lib/data";
import { scan, follow, chartPatterns, slipBack, DAILY, WEEKLY, STRONG } from "../lib/engine/shapes";
import { zones, zonesFrom, withNearestLow, chartZones, listed, CHART, zoneEvents, structure, DAILY_ZONES, WEEKLY_ZONES, MONTHLY_ZONES } from "../lib/engine/zones";
import { zoneStudy, monthlyBands, inTheWay } from "../lib/zone-study";
import { FIRST_VIEW, readView, writeView } from "../lib/saved-view";
import { FULL_HISTORY, readLook, writeLook } from "../lib/look-back";
import { divergences, rsiEvents } from "../lib/engine/rsi";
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
test("indicator series end on the same values as the single readings", () => {
  const C = series.map(b => b.c), b = bollinger(C), n = C.length - 1, w = C.slice(-20), m = w.reduce((s, x) => s + x, 0) / 20;
  assert.ok(Math.abs(cmfSeries(series)[n] - cmf(series)) < 1e-9);
  assert.equal(adxSeries(series).value[n], adx(series));
  assert.ok(Math.abs(b.upper[n] - (m + 2 * Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / 20))) < 1e-6);
});
test("Supertrend only tightens, and flips when a close crosses the line", () => {
  let flips = 0;
  for (const w of walks) {
    const { line, dir } = supertrend(w);
    for (let i = 10; i < w.length; i++) {
      assert.ok(dir[i] > 0 ? w[i].c >= line[i] : w[i].c <= line[i]);
      if (dir[i] === dir[i - 1]) assert.ok((line[i] - line[i - 1]) * dir[i] >= 0); else { flips++; assert.ok((w[i].c - line[i - 1]) * dir[i] > 0); }
    }
    const cut = supertrend(w.slice(0, 700)); assert.deepEqual(cut.line.slice(9), line.slice(9, 700));
  }
  assert.ok(flips > 50);
});
test("the Ichimoku cloud at a bar uses only prices from 26 bars earlier", () => {
  const w = series, x = ichimoku(w), i = 400, half = (n: number, to: number) => { const s = w.slice(to - n + 1, to + 1); return (Math.max(...s.map(b => b.h)) + Math.min(...s.map(b => b.l))) / 2; };
  assert.ok(Math.abs(x.conversion[i] - half(9, i)) < 1e-9 && Math.abs(x.base[i] - half(26, i)) < 1e-9);
  assert.ok(Math.abs(x.spanA[i] - (half(9, i - 26) + half(26, i - 26)) / 2) < 1e-9 && Math.abs(x.spanB[i] - half(52, i - 26)) < 1e-9);
  assert.ok(Number.isNaN(x.spanB[76]) && Number.isFinite(x.spanB[77]) && Math.abs(x.aheadB - half(52, w.length - 1)) < 1e-9);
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
  const daily = (time: string) => indicatorPanel(bars, weekly(bars), `${last.d}T${time}:00Z`, null, Date.parse(`${last.d}T${time}:00Z`)).groups.find(g => g.title === "Volume")!.rows[0].daily.value;
  assert.equal(daily("06:00"), "3.00×"); assert.equal(daily("10:00"), "0.05×");
});
test("panel has no broken numbers, for long and short histories", () => {
  for (const n of [60, 130, 300, 1500]) {
    const bars = series.slice(-n), text = JSON.stringify(indicatorPanel(bars, weekly(bars), "2024-02-08T10:00:00Z", bars.map(b => ({ d: b.d, c: 1000 }))));
    assert.ok(!/NaN|Infinity|undefined/.test(text) && !/\[null|,null[,\]]/.test(text), `${n} bars`);
  }
});
test("a last trade just before 15:30 does not keep the day open", () => {
  const day = "2026-12-24", trade = "2026-12-24T09:59:54Z";
  assert.equal(sessionOpen(day, trade, Date.parse("2026-12-24T10:05:00Z")), true);
  assert.equal(sessionOpen(day, trade, Date.parse("2026-12-24T10:30:00Z")), false);
  assert.equal(sessionOpen(day, "2026-12-24T10:00:00Z", Date.parse("2026-12-24T10:05:00Z")), false);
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
test("a new DeMark setup restarts the countdown only when the published rule says so", () => {
  // A fall, a short bounce that ends the setup, then a second fall. `drop` sets the size of the second setup.
  const twice = (drop: number) => {
    const c = [100, 100, 100, 100], step = (d: number, k: number) => { while (k--) c.push(c[c.length - 1] + d); };
    step(-1, 9); step(1.5, 2); step(-drop, 11);
    const d = demark(c.map((x, i) => ({ d: String(i), o: x, h: x + 0.1, l: x - 0.1, c: x, v: 1 })));
    assert.equal(d.events.filter(e => e.name === "DeMark buy 9").length, 2);
    return d.countdown!.n;
  };
  assert.equal(twice(0.8), 11, "a smaller setup leaves the count running");
  assert.equal(twice(1), 1, "a setup of one to two times the size restarts it");
  assert.equal(twice(2.2), 12, "a setup over twice the size leaves it running");
  // One long setup. Wide bars stop the countdown from advancing after bar 18.
  const long = (n: number) => demark(Array.from({ length: n }, (_, i) => ({ d: String(i), o: 200 - i, h: 200.1 - i, l: (i < 18 ? 199.9 : 190) - i, c: 200 - i, v: 1 }))).countdown!.n;
  assert.ok(long(25) > 0); assert.equal(long(26), 0, "setup bar 22 restarts it");
});
test("DeMark 9s are perfected by count 8 or later, and a 13 carries a risk level that a close can break", () => {
  let later = 0, never = 0, plus = 0, broken = 0;
  for (const w of walks) {
    const d = demark(w), out = (side: "buy" | "sell", j: number) => (side === "buy" ? -w[j].l : w[j].h);
    for (const e of d.events) {
      const side = e.name.includes("buy") ? "buy" as const : "sell" as const;
      if (e.name.endsWith("9")) {
        const need = Math.max(out(side, e.i - 3), out(side, e.i - 2)), early = Math.max(out(side, e.i - 1), out(side, e.i)) >= need;
        assert.equal(early, e.perfected === e.i);
        if (e.perfected == null) never++; else if (e.perfected > e.i) { later++; assert.ok(out(side, e.perfected) >= need && w.slice(e.i, e.perfected).every((_, k) => out(side, e.i + k) < need)); }
      } else assert.ok(side === "buy" ? e.risk! < w[e.i].l : e.risk! > w[e.i].h);
    }
    // A + meets the two-bar rule but not the count 8 rule, so it always sits between 12 and 13.
    for (const m of d.marks.filter(m => m.plus)) { plus++; assert.ok(m.side === "buy" ? w[m.i].c <= w[m.i - 2].l : w[m.i].c >= w[m.i - 2].h); }
    for (let n = 300; n <= w.length; n += 50) { const B = w.slice(0, n), t = lastThirteen(demark(B), B); if (t?.broken != null) { broken++; assert.ok(t.side === "buy" ? B[t.broken].c < t.risk : B[t.broken].c > t.risk); } }
  }
  assert.ok(later && never && plus && broken, `${later} ${never} ${plus} ${broken}`);
});
test("DeMark levels: trigger is a price flip, a finished close decides it, and only a signal in play is drawn", () => {
  const seen: Record<string, number> = {};
  for (const w of walks) for (let n = 250; n <= w.length; n += 25) {
    const B = w.slice(0, n), d = demark(B);
    for (const e of d.events.slice(-3)) {
      const p = followPlan(e, B), up = p.side === "buy"; seen[p.state] = (seen[p.state] ?? 0) + 1;
      assert.ok(up ? p.stop < B[e.i].l && p.target > p.stop : p.stop > B[e.i].h && p.target < p.stop);
      if (p.fired != null) { assert.equal(p.trigger, B[p.fired - 4].c); assert.ok(up ? B[p.fired].c > p.trigger : B[p.fired].c < p.trigger); }
      // The same signal read with its last bar unfinished cannot have triggered on that bar.
      assert.notEqual(followPlan(e, B, n - 1).fired, n - 1);
    }
    const p = demarkPlan(d, B); if (!p) continue;
    seen.drawn = (seen.drawn ?? 0) + 1;
    assert.ok(p.state === "waiting" || p.state === "triggered");
    if (p.state === "waiting") assert.equal(p.trigger, B[n - 4].c);
    assert.ok(p.side === "buy" ? B[n - 1].c >= p.stop && p.target > p.trigger : B[n - 1].c <= p.stop && p.target < p.trigger);
    assert.ok(!d.events.some(e => e.i > p.i && !e.name.includes(p.side)), "an opposite signal came later");
  }
  for (const k of ["waiting", "triggered", "reached", "failed", "drawn"]) assert.ok(seen[k], `${k} never tested`);
});
test("a recent 13 stays on the Indicators tab", () => {
  const w = walks.find(x => demark(x).events.some(e => e.name.endsWith("13") && e.i > 300))!, e = demark(w).events.find(e => e.name.endsWith("13") && e.i > 300)!, B = w.slice(0, e.i + 1);
  const cell = indicatorPanel(B, weekly(B), "2030-01-01T10:00:00Z", null).groups.find(g => g.title === "DeMark")!.rows[1].daily;
  assert.match(cell.value, /^(Buy|Sell) 13$/); assert.match(cell.tag, /Completed this day/);
});
test("counts obey wave rules", () => {
  for (const c of elliott(series, 0.1)) {
    const v = c.points.map(x => x.p * (c.points[1].p > c.points[0].p ? 1 : -1));
    assert.ok(v[2] > v[0]);
    if (v.length > 4) assert.ok(v[4] > v[1]);
  }
});
// Straight legs between the given prices, ten bars each.
const legs = (...prices: number[]): Bar[] => prices.slice(1).flatMap((to, k) => Array.from({ length: 10 }, (_, j) => prices[k] + ((to - prices[k]) * (j + 1)) / 10))
  .map((c, i) => ({ d: new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10), o: c, h: c, l: c, c, v: 1 }));
test("wave 2 is called done only after price turns from its end", () => {
  const stage = (...p: number[]) => elliott(legs(150, 130, 115, 100, ...p), 0.12)[0]?.stage;
  assert.equal(stage(140, 120), "wave 2 forming");
  assert.equal(stage(140, 118, 135), "wave 3 possible");
  assert.equal(stage(140, 118, 150), "wave 3 started");
  assert.ok(!elliott(legs(150, 130, 115, 100, 140, 105, 125), 0.12).some(c => c.stage === "wave 3 possible")); // wave 2 gave back too much
});
test("a bounce inside a larger fall does not start a new count", () => {
  // The shape that was once read as "waves 1-2 done down" from 339, although the fall began at 384.
  const c = elliott(legs(279, 330, 384, 295, 339, 281, 320), 0.12);
  assert.equal(c.length, 1); assert.equal(c[0].stage, "three-part move"); assert.equal(c[0].bias, "up");
  assert.equal(c[0].points[0].p, 384); assert.equal(c[0].invalidation, 281);
});
test("published five-wave rules hold for every count", () => {
  const five = elliott(legs(150, 130, 100, 140, 120, 190, 160, 200, 175), 0.1)[0];
  assert.equal(five.stage, "five waves done"); assert.equal(five.bias, "down");
  // Wave 3 the shortest: not a five-wave move.
  assert.ok(!elliott(legs(150, 130, 100, 140, 120, 155, 141, 185, 165), 0.08).some(c => c.stage === "five waves done"));
  for (let n = 200; n <= series.length; n += 5) for (const c of elliott(series.slice(0, n), 0.08)) {
    const s = c.points[1].p > c.points[0].p ? 1 : -1, v = c.points.map(x => x.p * s);
    assert.ok(c.points.every((x, k) => !k || x.i > c.points[k - 1].i));
    if (/^wave|five/.test(c.stage)) {
      assert.ok(v[2] > v[0], "wave 2 stays beyond the start"); if (v.length > 4) assert.ok(v[4] > v[1], "wave 4 stays out of wave 1");
    }
    if (c.stage === "five waves done") { const [a, b, d] = [v[1] - v[0], v[3] - v[2], v[5] - v[4]]; assert.ok(!(b < a && b < d), "wave 3 is not the shortest"); }
  }
});
test("flat, triangle, diagonal and smaller waves are recognised", () => {
  const top = (...p: number[]) => elliott(legs(60, 80, 100, ...p), 0.08).map(c => c.stage);
  assert.ok(top(80, 99, 78, 88).includes("flat"));
  assert.ok(top(75, 95, 81, 92, 84, 91.5).includes("triangle"));
  const wedge = legs(140, 120, 100, 130, 108, 134, 120, 138, 125);
  assert.ok(elliott(wedge, 0.08).some(c => c.stage === "diagonal done" && c.bias === "down"));
  const B = legs(100, 110, 105, 130, 118, 140), end = (i: number, t: "L" | "H") => ({ t, i, p: t === "L" ? B[i].l : B[i].h, seen: i });
  assert.ok(splitsInto(5, B, end(0, "L"), end(B.length - 1, "H"), 0.12)); assert.ok(!splitsInto(3, B, end(0, "L"), end(B.length - 1, "H"), 0.12));
});
test("bigger picture: major low, waves (1) and (2), levels and targets", () => {
  // Fall in three waves, rise in three, pullback in three, then a turn up.
  const read = (...p: number[]) => bigPicture(legs(440, 445, 440, 445, 440, 449, ...p), 0.12, 520)!, b = read(231, 352, 224, 325, 240, 384, 295, 339, 281, 316);
  assert.equal(b.stage, "wave 3 possible"); assert.equal(b.dir, "up");
  assert.deepEqual([b.origin.p, b.one!.p, b.two!.p].map(Math.round), [224, 384, 281]);
  assert.deepEqual(b.prior.points.map(p => p.label), ["A", "B", "C"]); assert.equal(b.insideOne.kind, "three"); assert.equal(b.insideTwo.kind, "three");
  assert.equal(b.first, 339); assert.equal(b.confirm, 384); assert.equal(b.invalid, 224); assert.equal(Math.round(b.targets[0]), 441);
  // A rise whose wave iv enters wave i is never called five waves.
  assert.notEqual(read(224, 325, 240, 360, 279, 384, 281, 316).insideOne.kind, "five");
  // Once price passes wave (1), the count reads as wave (3) and warns below wave (2), then fails below the start.
  const later = read(231, 352, 224, 384, 281, 430);
  assert.equal(later.stage, "wave 3"); assert.equal(Math.round(later.warning!), 281); assert.equal(Math.round(later.invalid), 224);
});
test("the bigger picture reads double corrections, expanded flats and a five-wave trend", () => {
  // Bharat Bijlee's daily swings: a W-X-Y fall, wave (1) to 2,660, then an expanded flat that goes above it.
  const pad = [5400, 5500, 5400, 5500, 5450], fall = [5690, 2350, 3475, 2052, 3270, 2009];
  const b = bigPicture(legs(...pad, ...fall, 2544, 2216, 2660, 2320, 2789, 2291, 2815), 0.12, 750)!;
  assert.equal(b.trend, false); assert.equal(b.prior.form, "wxy");
  assert.deepEqual(b.prior.points.map(p => [p.label, Math.round(p.p)]), [["W", 2350], ["X", 3475], ["Y", 2009]]);
  assert.deepEqual([b.one!.p, b.two!.p].map(Math.round), [2660, 2291]); assert.equal(b.insideTwo.form, "expanded flat");
  assert.equal(Math.round(b.targets[1]), 3344); assert.equal(Math.round(b.hurdle!), 3270);
  // Its weekly history: five waves up are wave (1), and the fall since then is wave (2).
  const w = bigPicture(legs(260, 255, 260, 255, 260, 212, 462, 325, 1085, 685, 5690, 2350, 3475, 2009, 2815), 0.22, 750)!;
  assert.equal(w.trend, true); assert.equal(w.dir, "up"); assert.equal(w.insideOne.kind, "five");
  assert.deepEqual([w.origin.p, w.one!.p, w.two!.p].map(Math.round), [212, 5690, 2009]); assert.equal(w.stage, "wave 3 possible");
});
test("Karnataka Bank is not an expanding diagonal, in the wave prices or on the page", () => {
  // Wave iii is longer than wave i in rupees but not in percent, and the two trendlines close instead of opening.
  assert.equal(diagonalKind([162.2, 212.8, 169.1, 220.4, 175.3, 370.8], [0, 68, 122, 184, 228, 422]), null);
  const b = bigPicture(legs(175, 180, 175, 180, 175, 180, 162.2, 212.8, 169.1, 220.4, 175.3, 345.9, 288, 370.8, 266.7), 0.12, 750)!;
  assert.equal(b.insideOne.form, "impulse"); assert.deepEqual(b.insideOne.points.map(p => Math.round(p.p)), [213, 169, 346, 288, 371]);
});
/** One bar a week along straight lines, so that a few prices stand for many years. */
const yearly = (from: string, ...p: number[]): Bar[] => legs(...p).map((b, k) => ({ ...b, d: new Date(Date.parse(from) + k * 7 * 864e5).toISOString().slice(0, 10) }));
test("the weekly count reads the full history, so Karnataka Bank's rise from 2020 is wave (3) and not wave (1)", () => {
  const before = [16, 12, 5.4, 43, 21, 94, 51, 195, 38, 143, 47, 147, 51, 165, 84, 128, 34.2], rise = [81.85, 55.2, 168.5, 124.5, 285, 162.2, 213, 169, 346, 288, 370.8, 266.7];
  const full = yearly("2015-01-05", ...before, ...rise), cut = 10 * (before.length - 1) - 5, B = full.slice(cut), h = { symbol: "T", name: "T", bars: B, asOf: "2030-01-01T00:00:00Z", adjustments: [] };
  const view = (older?: Bar[]) => analyze({ ...h, older }), short = view(), long = view(full.slice(0, cut));
  assert.equal(short.views.weekly.big!.stage, "wave 2"); assert.equal(short.charts.long, null);
  const b = long.views.weekly.big!; assert.equal(b.stage, "wave 4");
  assert.deepEqual(b.main.map(p => `${p.label} ${Math.round(p.value)}`), ["0 5", "(1) 195", "(2) 34", "(3) 371", "(4)? 267"]); assert.equal(b.levels.invalid, 195);
  // Every point must exist on the chart it is drawn on, and nothing but the Elliott count and the bands may change.
  const days = new Set(long.charts.long!.bars.map(x => x.time)); assert.ok(b.main.every(p => days.has(p.time)));
  assert.deepEqual([long.plans, long.charts.weekly, long.views.weekly.demark], [short.plans, short.charts.weekly, short.views.weekly.demark]);
  assert.deepEqual(read({ symbol: "T", name: "T", cap: 1000, on: B[0].d }, B, [], full.slice(0, cut))?.last, B.at(-1)!.d);
});
test("the daily Elliott chart reaches back to the first price, and the count does not change with it", () => {
  const full = yearly("2005-01-03", ...Array.from({ length: 90 }, (_, k) => (k % 2 ? 1.2 : 1) * (0.004 + k))), B = full.slice(400), h = { symbol: "T", name: "T", bars: B, asOf: "2030-01-01T00:00:00Z", adjustments: [] };
  const long = analyze({ ...h, older: full.slice(0, 400) }), short = analyze(h), c = fullDaily(long), days = new Set(c.bars.map(b => b.time));
  assert.equal(c.bars.length, full.length); assert.equal(c.bars[0].time, full[0].d); assert.ok(c.bars.every(b => b.low > 0)); assert.equal(fullDaily(short).bars.length, B.length);
  assert.ok([...long.views.daily.big!.main, ...c.waves].every(p => days.has(p.time))); assert.equal(c.sma200.length, full.length - 199);
  assert.deepEqual([long.charts.daily, long.prices], [short.charts.daily, short.prices]);
});
test("a fall still in wave A is not also drawn as a finished a-b-c", () => {
  const b = analyze({ symbol: "T", name: "T", bars: yearly("2016-01-04", 40, 38, 40, 34.2, 81.85, 55.2, 285, 162.2, 370.8, 312, 327, 266.7), asOf: "2030-01-01T00:00:00Z", adjustments: [] }).views.weekly.big!;
  assert.equal(b.stage, "wave 2"); assert.equal(b.correction?.stage, "A"); assert.deepEqual(b.insideTwo, []);
});
test("history is split at ten years, and prices before an impossible jump or a long gap are not used", () => {
  const day = (k: number) => new Date(Date.UTC(2010, 0, 1) + k * 864e5).toISOString().slice(0, 10), flat = () => Array.from({ length: 5000 }, (_, k): Bar => ({ d: day(k), o: 100, h: 101, l: 99, c: 100, v: 1000 }));
  const whole = eras(flat()); assert.equal(whole.older.length + whole.bars.length, 5000); assert.equal(whole.older[0].d, day(0));
  const last = whole.bars.at(-1)!.d; assert.equal(whole.bars[0].d, `${+last.slice(0, 4) - 10}${last.slice(4)}`);
  // A split entered too early: a fall to a fifth, then back up.
  const wrong = flat(); for (let k = 300; k < 400; k++) { const b = wrong[k]; b.o /= 5; b.h /= 5; b.l /= 5; b.c /= 5; }
  const w = eras(wrong); assert.equal(w.older[0].d, day(400)); assert.deepEqual(w.olderNotes, []);
  const gap = eras(flat().filter((_, k) => k < 200 || k > 450)); assert.equal(gap.older[0].d, day(451));
  // A plain old split is adjusted, noted apart from recent ones, and moves only the days before it.
  const old = flat(); for (let k = 0; k < 500; k++) { const b = old[k]; b.o *= 2; b.h *= 2; b.l *= 2; b.c *= 2; }
  const s = eras(old); assert.equal(s.older[0].c, 100); assert.deepEqual([s.olderNotes.map(x => x.d), s.adjustments], [[day(500)], []]);
});
test("every Elliott shape has a name", () => {
  assert.deepEqual([[0, 100, 5, 102], [0, 100, -20, 120], [0, 100, -20, 90], [0, 100, 50, 150]].map(flatKind), ["regular", "expanded", "running", null]);
  const t = (v: number[], rising = true) => triangleKind(v, rising);
  assert.equal(t([0, 100, 20, 80, 40, 65]), "contracting"); assert.equal(t([0, 100, -15, 80, 20, 60]), "running"); assert.equal(t([0, 100, 20, 99, 50, 90]), "ascending");
  assert.equal(t([0, 100, 20, 70, 21, 50]), "descending"); assert.equal(t([0, 100, 20, 70, 21, 50], false), "ascending"); assert.equal(t([0, 100, -10, 130, -60, 170]), "expanding");
  assert.equal(diagonalKind([100, 200, 140, 225, 190, 240]), "contracting"); assert.equal(diagonalKind([100, 150, 120, 190, 140, 250]), "expanding"); assert.equal(diagonalKind([100, 150, 120, 220, 180, 250]), null);
  assert.ok(truncated([0, 50, 20, 150, 100, 140])); assert.ok(!truncated([0, 50, 20, 150, 100, 160]));
  assert.ok(tripleThree([0, 100, 50, 120, 60, 170])); assert.ok(!tripleThree([0, 50, 20, 120, 80, 150]));
  assert.equal(extended([0, 50, 20, 150, 100, 150]), 3); assert.equal(extended([0, 50, 20, 75, 55, 110]), null);
});
test("the bigger picture reads an unfinished fifth wave and five waves of uneven size", () => {
  // Nippon Life India AMC, daily: waves (1) to (3) done and wave (4) still above wave (1).
  const n = bigPicture(legs(440, 460, 440, 460, 445, 460, 430, 816, 498, 1270, 882, 1131, 972), 0.12, 750)!;
  assert.equal(n.stage, "wave 4"); assert.equal(n.dir, "up"); assert.deepEqual([n.first, n.confirm, n.invalid].map(x => Math.round(x!)), [1131, 1270, 816]);
  // A fall into wave (1) rules that reading out.
  assert.equal(bigPicture(legs(440, 460, 440, 460, 445, 460, 430, 816, 498, 1270, 780, 1000), 0.12, 750)!.four, null);
  // EPACK Durable: the small early wave 2 needs a finer swing than the later waves.
  const e = bigPicture(legs(500, 480, 500, 480, 500, 480, 670, 316, 415, 340, 390, 196, 303, 214, 270, 150, 175, 135, 138), 0.12, 750)!;
  assert.equal(e.prior.kind, "five"); assert.equal(Math.round(e.prior.points.at(-1)!.p), 135);
});
test("three legs up that passed every earlier price are waves (1) to (3), not A-B-C", () => {
  // Quality Power, daily: the listing high of 431 was passed long ago, and there is no real pullback from 1,788 yet.
  const swings = [420, 431, 340, 365, 268, 379, 330, 931, 703, 1082, 644, 862, 581, 1441, 970, 1681, 1243, 1788], q = bigPicture(legs(...swings, 1650), 0.12, 750)!;
  assert.equal(q.stage, "wave 3"); assert.equal(q.dir, "up"); assert.ok(q.trend);
  assert.deepEqual([q.origin, q.one!, q.two!, q.three!].map(x => Math.round(x.p)), [268, 1082, 581, 1788]);
  assert.deepEqual([q.confirm, q.warning, q.invalid].map(x => Math.round(x!)), [1082, 581, 268]); assert.equal(Math.round(q.targets[1]), 1898); assert.equal(Math.round(q.turn!), 1243);
  // Wave (3) reads as a diagonal, and the page has to say that this is not a clean impulse.
  assert.equal(q.insideThree.form, "diagonal");
  // A larger fall came first and has not been recovered, so the same legs can be a correction and stay A-B-C.
  const c = bigPicture(legs(...Array(40).fill(0).map((_, k) => 2600 - 40 * k), ...swings.slice(2), 1650), 0.12, 160)!;
  assert.equal(c.stage, "turning"); assert.deepEqual(c.prior.points.map(p => p.label), ["A", "B", "C"]);
});
test("the daily count is fitted inside the weekly count, and never forced", () => {
  // Each step is stretched to 25 days so that the weekly chart has enough bars.
  const nest = (...p: number[]) => {
    const D: Bar[] = [];
    for (let k = 1; k < p.length; k++) for (let j = 1; j <= 25; j++) {
      const a = p[k - 1] + ((p[k] - p[k - 1]) * (j - 1)) / 25, b = p[k - 1] + ((p[k] - p[k - 1]) * j) / 25;
      D.push({ d: new Date(Date.UTC(2020, 0, 6) + D.length * 864e5).toISOString().slice(0, 10), o: a, c: b, h: Math.max(a, b), l: Math.min(a, b), v: 1e5 });
    }
    const W = weekly(D), week = bigPicture(W, 0.22, 520, 40); return { week, n: nestDaily(D, W, week), own: bigPicture(D, 0.12, 750) };
  };
  const climb = (a: number, b: number, n: number) => Array.from({ length: n }, (_, k) => a + ((b - a) * (k + 1)) / n);
  const rise = [130, 100, ...climb(100, 200, 3), 140, ...climb(140, 610, 14), 450, ...climb(450, 950, 26)];
  // Tips Music: weekly wave (2) ended at 481, so the daily count starts there although the daily chart alone starts at the top.
  const tips = nest(...rise, 551, 718, 600, 481, 741, 616, 850, 717, 775);
  assert.equal(tips.week!.dir, "up"); assert.ok(tips.n.fit === "refitted" || tips.n.fit === "fits"); assert.equal(tips.n.big!.dir, "up"); assert.equal(Math.round(tips.n.big!.origin.p), 481);
  // Five waves down cannot be a finished correction, so the conflict is stated and the daily count is left alone.
  const infy = nest(...rise, 640, 820, 500, 560, 440, 560, 520);
  if (infy.n.five) { assert.equal(infy.n.fit, "conflict"); assert.deepEqual(infy.n.big, infy.own); }
  assert.ok(infy.n.five, `got ${infy.n.fit}`);
});
test("a daily count starts at a 52-week low or high, not where the window begins", () => {
  // The shape of BSE Ltd: a low at 135, then a rise far longer than the 750-day window.
  const climb = (a: number, b: number, n: number) => Array.from({ length: n }, (_, k) => a + ((b - a) * (k + 1)) / n);
  const path = [349, ...climb(349, 135, 40), ...climb(135, 1088, 260), ...climb(1088, 705, 60), ...climb(705, 2044, 130), ...climb(2044, 1227, 40), ...climb(1227, 4447, 300), ...climb(4447, 3000, 85), ...climb(3000, 4200, 60)];
  const bar = (p: number, i: number, a = i ? path[i - 1] : p): Bar => ({ d: new Date(Date.UTC(2022, 0, 3) + i * 864e5).toISOString().slice(0, 10), o: a, c: p, h: Math.max(a, p), l: Math.min(a, p), v: 1e5 });
  const up = path.map(p => bar(p, 0)).map((_, i) => bar(path[i], i)), down = up.map(b => ({ ...b, o: 1e4 / b.o, c: 1e4 / b.c, h: 1e4 / b.l, l: 1e4 / b.h }));
  for (let n = path.length - 60; n <= path.length; n += 5) {
    assert.equal(Math.round(bigPicture(up.slice(0, n), 0.12, 750)!.start.p), 135, `rise, ${n} days`);
    assert.equal(Math.round(bigPicture(down.slice(0, n), 0.12, 750)!.start.p), Math.round(1e4 / 135), `fall, ${n} days`);
  }
  // The window opens in the middle of the rise, and a price above the end of the move stops the search.
  assert.ok(up[path.length - 750].l > 200);
  const spike = up.map((b, i) => (i === 200 ? { ...b, h: 9000 } : b)), at = majorTurn(spike, { i: 300, p: spike[300].l, label: "" }, { i: 830, p: 4447, label: "" });
  assert.equal(at.i, 201);
});
test("the page says so when the daily and weekly charts number the same turn differently", () => {
  const D = legs(440, 460, 440, 460, 445, 460, 430, 816, 498, 1270, 882, 1131), b = bigPicture(D, 0.12, 750)!; assert.ok(b.four);
  const text = (at: typeof b.four, wave: "(2)" | "(4)") => explainBig(b, D, "daily", { big: b, fit: "fits", at, wave, five: false, week: "up" }).sections.find(x => x.title === "Fit with the weekly count")!.text;
  assert.match(text(b.four, "(2)"), /^Partly\..*weekly chart numbers that turn wave \(2\) and this one wave \(4\)/); assert.match(text(b.two, "(4)"), /^Partly\..*wave \(4\) and this one wave \(2\)/);
  assert.match(text(b.four, "(4)"), /^Fits\./); assert.match(text(b.origin, "(2)"), /^Fits\./);
});
test("every finished wave 1 and 2 appears on the stock page", () => {
  let seen = 0;
  for (let n = 250; n <= series.length; n += 7) {
    const B = series.slice(0, n), w = wave12(B, 0.12); if (!w) continue;
    seen++; assert.ok(elliott(B, 0.12).some(c => c.stage === (w.started == null ? "wave 3 possible" : "wave 3 started") && c.invalidation === w.q[2].p), `bar ${n}`);
  }
  assert.ok(seen > 10);
});
test("unadjusted 1:1 bonus is detected", () => {
  const b = series.slice(0, 50).map(x => ({ ...x }));
  for (let i = 25; i < 50; i++) { b[i].o /= 2; b[i].h /= 2; b[i].l /= 2; b[i].c /= 2; }
  b[25].o = b[24].c / 2;
  assert.equal(adjust(b).length, 1);
});
test("a demerger is adjusted without touching volume, and a crash that recovers the same day is left alone", () => {
  const cut = (close: number) => { const b = series.slice(0, 50).map(x => ({ ...x })), last = b[24].c; for (let i = 25; i < 50; i++) Object.assign(b[i], { o: last * 0.374, h: last * 0.99, l: last * 0.37, c: last * close }); return b; };
  const b = cut(0.38), v = b[0].v, c = b[0].c, notes = adjust(b);
  assert.match(notes[0], /63% overnight fall looks like a demerger/); assert.equal(b[0].v, v); assert.ok(Math.abs(b[0].c / c - 0.374) < 1e-9);
  assert.equal(adjust(cut(0.86)).length, 0);
});
test("an unfinished bar cannot confirm a breakout or a divergence", () => {
  const B = path([[0, 100], [230, 130], [260, 100], [280, 115], [300, 101], [313, 114], [314, 114]]);
  B.push({ d: "2021-01-01", o: 114, h: 117.5, l: 114, c: 117, v: 3000 });
  const stage = (done: number) => chartPatterns(B, DAILY, done).find(p => p.name === "Double bottom")!.stage;
  assert.equal(stage(B.length), "confirmed"); assert.equal(stage(B.length - 1), "forming");
  for (const w of walks) for (const d of divergences(w, undefined, 1400)) assert.ok((d.seen ?? 0) < 1400 && (d.triggered ?? 0) < 1400);
});
test("reward to risk is measured from the confirmation level", () => {
  const a = analyze({ symbol: "T", name: "T", bars: series, asOf: "2030-01-01T00:00:00Z", adjustments: [] });
  assert.ok(Math.abs(a.plans.daily.rr - (a.plans.daily.targets[0] - a.plans.daily.trigger) / (a.plans.daily.trigger - Math.min(a.plans.daily.support * 0.995, a.plans.daily.trigger - atrSeries(series).at(-1)!))) < 1e-9 && a.plans.daily.rr2 > a.plans.daily.rr);
});
test("support stays until a close below it, however close price comes", () => {
  const T = (t: "H" | "L", p: number, i = 0): Pivot => ({ t, i, p, seen: i }), one = (p: number): Level => ({ lo: p, hi: p, touches: [T("L", p)] });
  // Hindustan Copper, December 2026: the 363 zone stays at 372 and at 363, and goes only with a close below it.
  const zone: Level = { lo: 363, hi: 366, touches: [T("H", 365), T("H", 366), T("H", 363)] }, levels = [one(329), zone, one(390)];
  let held: Level | null = null; const go = (c: number, z = levels) => (held = holdSupport(held, z, c))?.lo;
  assert.deepEqual([go(400), go(385), go(372), go(364), go(363)], [390, 363, 363, 363, 363]);
  // Zones redrawn lower do not move it. A nearer level that price has closed above does.
  assert.equal(go(364, [one(329), { ...zone, lo: 355 }]), 363);
  assert.deepEqual([go(362), go(364)], [329, 363]);
  // The second support is a level with several turns before a nearer single one. Close levels get a stop one normal movement under confirmation.
  const l = cardLevels(372, 9, 0.03, 0, zone, [{ lo: 374, hi: 375, touches: [T("H", 375)] }], [one(340), { lo: 300, hi: 309, touches: [T("L", 300), T("H", 309)] }], [380, 390, 392, 403], 0, 0);
  assert.deepEqual([l.support, l.major, l.majorTurns, l.trigger, l.targets[0], l.targets[1], l.stop], [363, 309, 2, 375, 390, 403, 363 * 0.995]);
  assert.equal(cardLevels(372, 20, 0.03, 0, zone, [{ lo: 374, hi: 375, touches: [T("H", 375)] }], [], [], 0, 0).stop, 355);
});
test("a nearer swing that the zones leave out is still a level on the card", () => {
  const T = (t: "H" | "L", p: number): Pivot => ({ t, i: 0, p, seen: 0 }), z = (lo: number, hi: number): Level => ({ lo, hi, touches: [T("L", lo), T("H", hi)] });
  // TCS weekly, December 2026: 1,977 to 2,032 was shown although price had turned at 2,317 and 2,346. Vipul Organics weekly passed over a high at 209.
  assert.deepEqual(withNearest([z(1977, 2032), z(2565, 2625)], [T("L", 2317), T("L", 2346), T("H", 2495), T("H", 2476)], 2475).slice(2).map(x => x.lo), [2346, 2495]);
  assert.equal(withNearest([z(100, 104)], [T("L", 101), T("H", 103)], 102).length, 1);
});
test("daily support: old resistance supports only after a confirmed breakout, and goes with a close below its zone", () => {
  const bar = (c: number, k: number, v = 100, w = 1): Bar => ({ d: new Date(Date.UTC(2024, 0, 1) + k * 864e5).toISOString().slice(0, 10), o: c, h: c + w, l: c - w, c, v });
  // A rise to a high of 121, a fall, then a close far above it.
  const path = [...Array.from({ length: 30 }, (_, k) => 90 + k), 120, ...Array.from({ length: 12 }, (_, k) => 118 - 2 * k), ...Array.from({ length: 11 }, (_, k) => 98 + 2 * k)];
  const at = (more: number[], v = 100) => { const B = [...path, ...more].map((c, k) => bar(c, k, k >= path.length ? v : 100)), s = supports(B); B.forEach(() => s.step()); return { now: s.now(), zone: s.zones.find(z => z.swings.some(x => x.p === 121))! }; };
  assert.equal(at([]).zone.role, "resistance");
  assert.equal(at([123]).zone.role, "resistance"); // one close on normal volume waits for a second
  assert.equal(at([123, 124]).zone.role, "support"); assert.equal(at([124], 200).zone.role, "support"); // two closes, or one on heavy volume
  assert.equal(at([123, 118]).zone.role, "resistance");
  const up = at([123, 124]); assert.equal(up.now.primary, up.zone); assert.ok(up.zone.lo < 121 && up.zone.hi > 121 && up.zone.hi - up.zone.lo < 2);
  assert.equal(at([123, 124, 119]).zone.role, "resistance");
});
test("days quoted at a tenth of the price are left out, and a real split is not", () => {
  const B = (c: number[]) => c.map((x, i) => ({ d: new Date(Date.UTC(2019, 11, 1) + i * 864e5).toISOString().slice(0, 10), o: x, h: x, l: x, c: x, v: 1 }));
  const x = eras(B([129, 130, 13, 13.1, 131, 132])); assert.deepEqual(x.bars.map(b => b.c), [129, 130, 131, 132]); assert.match(x.adjustments[0], /10 times too low/);
  assert.equal(misscaled(B([129, 130, 13, 13.1, 13.2, 13, 13.1, 13.2, 13])).dropped.length, 0);
});
test("an index keeps its days without volume, and a stock does not", () => {
  const res = { timestamp: [0, 86400], indicators: { quote: [{ open: [1, 2], high: [1, 2], low: [1, 2], close: [1, 2], volume: [0, 5] }] } };
  assert.deepEqual([toBars(res, true).map(b => b.v), toBars(res).length], [[0, 0], 1]);
});
test("the card's support never moves down without a close below it, on any timeframe", () => {
  const seen = { daily: 0, weekly: 0, monthly: 0 };
  for (const w of walks) for (const [tf, B] of [["daily", w], ["weekly", weekly(w)], ["monthly", monthly(w)]] as const) {
    let before: { support: number; supportLevel: Level | null } | null = null;
    for (const l of levelHistory(B, tf)) { const c = B[l.i].c; if (before?.supportLevel && c >= before.support) { seen[tf]++; assert.ok(l.support >= before.support, `${tf} bar ${l.i}`); } assert.ok(l.support <= c && l.trigger >= c); before = l; }
  }
  assert.ok(Math.min(...Object.values(seen)) > 20);
});
test("inside an unfinished week or month, a day's close below support moves it down and confirmation waits", () => {
  let gone = 0;
  for (const w of walks) for (const l of levelHistory(monthly(w), "monthly")) {
    if (!l.supportLevel) continue;
    const under = l.later(l.support * 0.99), over = l.later(l.trigger * 1.01), same = l.later(l.support);
    assert.ok(under.lost === l.support && under.support < l.support * 0.99 + 1e-9); assert.deepEqual([over.trigger, over.support, same.support, same.lost], [l.trigger, l.support, l.support, null]); gone++;
  }
  assert.ok(gone > 20);
});
test("the card has a plan for each timeframe with enough history, and its levels are in order", () => {
  const at = (n: number) => analyze({ symbol: "X.NS", name: "X", bars: series.slice(0, n).map(b => ({ ...b })), asOf: "2030-01-01T00:00:00Z", adjustments: [] }).plans;
  assert.deepEqual([at(100).weekly, at(100).monthly], [null, null]);
  const all = at(series.length);
  for (const p of [all.daily, all.weekly!, all.monthly!]) {
    const price = series.at(-1)!.c;
    assert.ok(p.support < price && p.trigger >= price && p.targets[0] > p.trigger && p.targets[1] > p.targets[0]);
  }
  const june = series.filter(b => b.d.startsWith("2021-06")), month = monthly(series).find(m => m.d === "2021-06-01")!;
  assert.deepEqual([month.o, month.h, month.l, month.c], [june[0].o, Math.max(...june.map(b => b.h)), Math.min(...june.map(b => b.l)), june.at(-1)!.c]);
});
test("no look-ahead: the card's levels on a day do not change when later bars arrive", () => {
  const plain = ({ later, ...x }: { later: unknown; i: number }) => x, all = [...levelHistory(series, "daily")].map(plain);
  for (let i = 100; i < series.length; i += 100) assert.deepEqual([...levelHistory(series.slice(0, i + 1), "daily")].map(plain).at(-1), all.find(x => x.i === i));
  assert.equal(levelsNow(series.slice(0, 40), "daily", 100), null);
});
test("stop hit returns a loss of one risk unit plus cost", () => {
  const flat = Array.from({ length: 70 }, (_, i) => ({ d: String(i), o: 100, h: 101, l: i === 3 ? 80 : 99, c: 100, v: 1 }));
  const r = simulate(flat, 0, 90)!; assert.ok(r.ret < -0.09 && r.ret > -0.12);
});
test("full analysis runs", () => {
  const a = analyze({ symbol: "TEST.NS", name: "Test", bars: series, asOf: new Date().toISOString(), adjustments: [] });
  assert.ok(a.plans.daily.trigger > a.plans.daily.support && a.plans.daily.targets[1] > a.plans.daily.targets[0]);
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
test("double bottom is forming, then confirmed on any volume, then dropped once stopped", () => {
  const B = path([[0, 100], [230, 130], [260, 100], [280, 115], [300, 101], [313, 114], [314, 114]]);
  const f = chartPatterns(B).find(p => p.name === "Double bottom")!;
  assert.equal(f.stage, "forming"); assert.ok(Math.abs(f.level - 115 * 1.002) < 0.01);
  const bar = (c: number, v: number) => ({ d: "2021-01-01", o: c, c, h: c * 1.002, l: c * 0.998, v });
  const won = [...B, bar(117, 3000)];
  assert.equal(chartPatterns(won).find(p => p.name === "Double bottom")!.stage, "confirmed");
  const light = chartPatterns([...B, bar(117, 1000)]).find(p => p.name === "Double bottom")!;
  assert.equal(light.stage, "confirmed"); assert.ok(light.volume < STRONG);
  assert.ok(!chartPatterns([...won, bar(95, 1000)]).some(p => p.name === "Double bottom"));
});
// Textbook shapes after 260 quiet bars, stretched to several lengths. Each ends just before its break, and the last bar breaks it.
const textbook: [string, "up" | "down", number[], [number, number][]][] = [
  ["Ascending triangle", "up", [45, 65, 130, 200], [[0, 80], [0.15, 100], [0.3, 85], [0.5, 100], [0.65, 91], [0.8, 100], [0.9, 95], [1, 99.4]]],
  ["Triple bottom", "up", [65, 130, 200], [[0, 125], [0.15, 100], [0.32, 113], [0.5, 100], [0.67, 113], [0.85, 100], [1, 112]]],
  ["Triple top", "down", [65, 130, 200], [[0, 80], [0.15, 113], [0.32, 100], [0.5, 113], [0.67, 100], [0.85, 113], [1, 101]]],
  ["Rising wedge", "down", [65, 130, 200], [[0, 65], [0.1, 78], [0.25, 98], [0.4, 87], [0.6, 105], [0.75, 97], [0.9, 111], [1, 103.5]]],
  ["Broadening pattern", "up", [65, 130, 200], [[0, 90], [0.1, 103], [0.25, 95], [0.4, 109], [0.6, 89], [0.75, 115], [0.88, 100], [1, 119]]],
  ["Rectangle", "up", [65, 130, 200], [[0, 80], [0.15, 100], [0.32, 88], [0.5, 100], [0.66, 88], [0.83, 100], [0.92, 93], [1, 99.4]]],
  ["Symmetrical triangle breakdown", "down", [65, 130, 200], [[0, 80], [0.15, 110], [0.35, 90], [0.55, 106], [0.72, 94], [0.86, 103], [1, 97.5]]],
  ["Bear flag / pennant", "down", [22, 26], [[0, 120], [0.55, 90], [0.7, 94], [0.85, 92.5], [1, 93]]],
];
const breakOf = (len: number, turns: [number, number][], side: "up" | "down") => {
  const B = path([[0, turns[0][1] * 0.97], [260, turns[0][1]], ...turns.slice(1).map(([t, p]) => [260 + Math.round(t * len), p] as [number, number])]), c = B[B.length - 1].c * (side === "up" ? 1.06 : 0.94);
  return [...B, { d: "2030-01-01", o: c, c, h: c * 1.002, l: c * 0.998, v: 1000 }];
};
test("textbook shapes are found at many lengths, on light volume", () => {
  for (const [name, side, lengths, turns] of textbook) for (const len of lengths) {
    const B = breakOf(len, turns, side), e = scan(B).events.find(x => x.at === B.length - 1 && x.name === name);
    assert.ok(e && e.side === side, `${name}, ${len} bars: ${scan(B).events.filter(x => x.at === B.length - 1).map(x => x.name)}`);
  }
});
test("cups and rounding bottoms of 45 to 325 days are found", () => {
  for (const len of [45, 65, 100, 180, 260, 320]) for (const handle of [true, false]) {
    const n = handle ? Math.round(len * 0.88) : len, bowl = Array.from({ length: 21 }, (_, k) => [Math.round((n * k) / 20), 75 + 25 * (k / 10 - 1) ** 2] as [number, number]);
    const turns = [[0, 80], [260, 90], ...bowl.map(([i, p]) => [270 + i, p]), ...(handle ? [[270 + n + Math.round((len - n) / 2), 94], [270 + len, 99]] : [])] as [number, number][];
    const B = path(turns); B.push({ d: "2030-01-01", o: 103, c: 103, h: 103.2, l: 102.8, v: 1000 });
    const names = scan(B).events.filter(x => x.at === B.length - 1).map(x => x.name);
    if (handle) assert.ok(names.includes("Cup and handle"), `cup ${len}: ${names}`); else if (len >= 65) assert.ok(names.includes("Rounding bottom"), `bowl ${len}: ${names}`);
  }
});
test("a shape that can break either way is listed once while it forms, with both levels", () => {
  const f = chartPatterns(breakOf(100, textbook[6][3], "down").slice(0, -1)).filter(p => p.name.startsWith("Symmetrical triangle"));
  assert.equal(f.length, 1); assert.ok(f[0].below! < f[0].level);
});
test("a bar that touches both stop and target counts as stopped", () => {
  const bar = { d: "x", o: 100, h: 120, l: 80, c: 100, v: 1 };
  assert.deepEqual(follow([bar, bar], { at: 0, side: "up", stop: 90, targets: [105, 110] }), { hit1: false, hit2: false, stopped: true });
});
const confirmed = (B: Bar[]) => divergences(B).filter(d => d.seen != null).map(d => `${d.kind}|${d.a.i}|${d.b.i}|${d.seen}|${d.trigger}|${d.stop}`);
test("no look-ahead: confirmed divergences and RSI events do not change when later bars arrive", () => {
  let seen = 0;
  for (const w of walks) {
    const full = divergences(w).filter(d => d.seen != null), events = rsiEvents(rsi(w.map(b => b.c))); seen += full.length;
    for (let cut = 300; cut <= 1500; cut += 37) {
      const part = w.slice(0, cut), was = divergences(part);
      assert.deepEqual(confirmed(part), full.filter(d => d.seen! < cut).map(d => `${d.kind}|${d.a.i}|${d.b.i}|${d.seen}|${d.trigger}|${d.stop}`));
      assert.deepEqual(was.filter(d => d.triggered != null).map(d => `${d.b.i}|${d.triggered}`), full.filter(d => d.triggered != null && d.triggered < cut).map(d => `${d.b.i}|${d.triggered}`));
      assert.deepEqual(rsiEvents(rsi(part.map(b => b.c))), events.filter(e => e.i < cut));
    }
  }
  assert.ok(seen >= 40, `only ${seen} divergences to compare`);
});
test("each divergence type compares price and RSI the right way, with levels on the right side", () => {
  const kinds = new Set<string>();
  for (const d of walks.flatMap(w => divergences(w))) {
    kinds.add(d.kind);
    const dc = Math.sign(d.b.c - d.a.c), dr = d.b.r - d.a.r, s = d.side === "up" ? 1 : -1;
    assert.deepEqual([dc, Math.sign(dr)], { "Regular bullish": [-1, 1], "Hidden bullish": [1, -1], "Regular bearish": [1, -1], "Hidden bearish": [-1, 1] }[d.kind]);
    assert.ok(Math.abs(dr) >= 3 && (d.trigger - d.stop) * s > 0);
    assert.ok(d.targets[1] <= 0.05 || Math.abs(Math.abs(d.targets[1] - d.trigger) - 2 * Math.abs(d.trigger - d.stop)) < 1e-9);
  }
  assert.equal(kinds.size, 4);
});
test("regular bullish divergence goes from forming to confirmed to triggered, and a new low cancels it", () => {
  const turns: [number, number][] = [[0, 100], [100, 120], [112, 100], [122, 109], [140, 99], [143, 101.1]];
  const at = (B: Bar[]) => divergences(B).find(d => d.kind === "Regular bullish" && d.b.i === 140);
  assert.equal(at(path(turns))?.status, "forming");
  const held = path([...turns.slice(0, 5), [147, 103.9]]);
  assert.equal(at(held)?.status, "waiting");
  const bar = (c: number) => ({ d: "2021-01-01", o: c, c, h: c * 1.002, l: c * 0.998, v: 1000 });
  assert.equal(at([...held, bar(111)])?.status, "triggered");
  assert.equal(at([...held, bar(95)])?.status, "cancelled");
});
test("bullish failure swing: oversold, bounce, higher RSI dip, then a break of the bounce high", () => {
  const r = [...Array(60).fill(50), 35, 25, 32, 40, 36, 34, 38, 41, 45];
  assert.deepEqual(rsiEvents(r).filter(e => e.name.includes("failure")), [{ name: "Bullish failure swing", side: "up", i: 67 }]);
});
test("wave 3 list: each setup matches the shared rules, and the market cap limit and stale breakouts are applied", () => {
  let seen = 0; const dirs = new Set<string>();
  for (const w of walks) for (let n = 260; n <= w.length; n += 7) {
    const B = w.slice(0, n), price = B[n - 1].c;
    for (const s of setups(B)) {
      seen++;
      const k = s.dir === "up" ? 1 : -1; dirs.add(s.dir);
      assert.ok((s.breakout - s.stop) * k > 0 && (s.targets[1] - s.targets[0]) * k > 0 && s.back > 0);
      if (s.early != null) assert.ok((s.early - price) * k > 0 && (s.breakout - s.early) * k > 0);
      if (s.method === "big") { const b = dailyReading(B).daily.big!; assert.ok(b.dir === s.dir && b.stage.startsWith("wave 3") && s.stop === b.two!.p && s.breakout === b.confirm); }
      if (s.days == null) { if (s.method !== "big") assert.equal(wave12(B, s.method === "swing12" ? 0.12 : 0.08)?.started, null); }
      else assert.ok((price - s.breakout) * k > 0 && s.days <= FRESH && (B[n - 1 - s.days].c - s.breakout) * k > 0 && B[n - 1 - s.days].d === s.since);
    }
  }
  assert.ok(seen > 0 && dirs.size === 2);
  const setup = { method: "swing12" as const, dir: "up" as const, days: null, since: null, breakout: 110, stop: 90, targets: [120, 140] as [number, number], back: 50, early: null, five: null };
  const row = (symbol: string, mcap: number, extra = {}) => ({ symbol, name: symbol, price: 100, bar: "2026-01-01", mcap, daily: null, weekly: null, fit: "unclear" as const, setups: [{ ...setup, ...extra }] });
  const rows = [row("A", 999), row("B", 1000), row("C", 499), row("D", 5000, { days: 3 }), row("E", 5000, { method: "swing8" }), row("F", 5000, { dir: "down", breakout: 80 }), row("G", 5000, { dir: "down", breakout: 95 })];
  const names = (cap: number, dir?: "up" | "down") => { const x = pickRows(rows, "swing12", cap, dir); return [x.about.map(r => r.symbol), x.started.map(r => r.symbol)]; };
  assert.deepEqual(names(1000), [["B"], ["D"]]);
  assert.deepEqual(names(0), [["A", "B"], ["D"]], "nothing below the size the scan covers");
  assert.deepEqual(names(1000, "down"), [["G", "F"], []], "nearest first");
  const move = (price: number, targets: [number, number]) => targetMove({ price, setup: { ...setup, targets } });
  assert.ok(Math.abs(move(100, [120, 140])! - 30) < 1e-9 && Math.abs(move(100, [80, 60])! + 30) < 1e-9);
  assert.equal(move(100, [70, 30]), null, "one target is too far below the price to show");
});
test("wave 3 list: sorting keeps blanks last and ties in order, and leaves the original alone", () => {
  const rows = [["a", 2], ["b", null], ["c", 1], ["d", 2]] as [string, number | null][], by = (up: boolean) => sortLines(rows, r => r[1], up).map(r => r[0]).join("");
  assert.deepEqual([by(true), by(false), rows.map(r => r[0]).join("")], ["cadb", "adcb", "abcd"]);
  assert.deepEqual(sortLines(["b", "a", "c"], x => x, false), ["c", "b", "a"]);
});
test("wave 3 list: market cap follows the price, and only stocks that traded on the list's day are included", () => {
  const B = walks.flatMap(w => Array.from({ length: 40 }, (_, k) => w.slice(0, 900 + 15 * k))).find(x => setups(x).length)!, n = B.length;
  const c = { symbol: "A.NS", name: "A", cap: 1000, on: B[n - 11].d }, got = read(c, B)!;
  assert.ok(Math.abs(got.row!.mcap - 1000 * B[n - 1].c / B[n - 11].c) < 1e-9);
  assert.equal(read(c, B.slice(0, 50)), null);
  const list = collect([got, { last: got.last, row: null }, { last: "2031-01-01", row: { ...got.row!, symbol: "B.NS" } }]);
  assert.deepEqual([list.asOf, list.scanned, list.rows.map(r => r.symbol)], [got.last, 2, ["A.NS"]]);
});
/** One bar per price given, each opening at the close before it. */
const barsOf = (closes: number[]) => closes.map((c, i): Bar => { const o = closes[i - 1] ?? c; return { d: new Date(Date.UTC(2024, 0, 1) + i * 864e5).toISOString().slice(0, 10), o, c, h: Math.max(o, c) * 1.002, l: Math.min(o, c) * 0.998, v: 1e5 }; });
const leg = (from: number, to: number, n = 10) => Array.from({ length: n }, (_, k) => from + ((to - from) * (k + 1)) / n);
/** Three turns near 120 and three near 100, ending at 110. */
const range = [100, ...leg(100, 120), ...leg(120, 100), ...leg(100, 120.5), ...leg(120.5, 100.4), ...leg(100.4, 119.8), ...leg(119.8, 100.2), ...leg(100.2, 110, 5)];
test("support and resistance zones collect repeated turns, and price decides their role", () => {
  const B = barsOf(range), Z = zones(B, DAILY_ZONES).filter(z => z.touches.length > 1);
  assert.deepEqual(Z.map(z => [z.touches[0].t, z.touches.length]), [["L", 3], ["H", 3]]);
  const list = zoneStudy(B, "daily").list; assert.deepEqual(list.map(z => z.role), ["resistance", "support"]);
  assert.equal(inTheWay(list, "up", 112, 130)[0], list[0]); assert.equal(inTheWay(list, "up", 122, 130).length, 0); assert.equal(inTheWay(list, "down", 108, 90)[0], list[1]);
  assert.equal(zoneStudy(barsOf([...range, ...leg(110, 126, 8)]), "daily").list.at(0)!.role, "support", "old resistance is support once price is above it");
});
test("zones never overlap, stay narrow and hold every touch", () => {
  for (const w of walks) for (const z of [zones(w, DAILY_ZONES)]) z.forEach((x, k) => {
    assert.ok(x.hi / x.lo <= 1 + DAILY_ZONES.width[1] + 1e-9 && x.touches.every(t => t.p >= x.lo && t.p <= x.hi && t.i >= w.length - DAILY_ZONES.window));
    if (k) assert.ok(x.lo > z[k - 1].hi);
  });
  assert.deepEqual(zonesFrom([], 0.02, DAILY_ZONES), []);
});
test("the Levels chart keeps every bar of each timeframe, and reads its averages from daily closes", () => {
  const w = walks[0], prices = w.map(b => [b.d, b.o, b.h, b.l, b.c] as [string, number, number, number, number]), closes = w.map(b => b.c), last = w.at(-1)!;
  for (const [tf, set] of [["daily", w], ["weekly", weekly(w)], ["monthly", monthly(w)]] as const) {
    const cut = 400, c = levelsChart({ prices: prices.slice(cut), older: { prices: prices.slice(0, cut), adjusted: false } }, tf); assert.equal(c.bars.length, set.length); assert.equal(c.bars.at(-1)!.close, last.c); assert.equal(c.rsi.at(-1)!.time, set.at(-1)!.d);
    assert.deepEqual(c.averages.map(a => a.days), [20, 50, 100, 200]);
    for (const a of c.averages) { assert.equal(a.points.at(-1)!.value, emaLine(closes, a.days).at(-1)); const p = a.points[a.points.length >> 1], next = set[set.findIndex(b => b.d === p.time) + 1].d; assert.equal(p.value, emaLine(closes, a.days)[w.findLastIndex(b => b.d < next)]); }
    const n = barsIn(c.bars, last.d, 12); assert.ok(n > 0 && c.bars.at(-n)!.time >= `${+last.d.slice(0, 4) - 1}` && n < c.bars.length);
  }
  assert.deepEqual(offered("2026-02-01", "2026-12-30"), [6, 12]); assert.deepEqual(offered("2026-10-01", "2026-12-30"), [6]); assert.deepEqual(offered("2016-12-30", "2026-12-30"), [6, 12, 36, 60, 120]); assert.equal(offered("2003-01-01", "2026-12-30").at(-1), 1200);
});
test("weekly and monthly lines share a line when equal, and follow the switches", () => {
  const p = (support: number, trigger: number) => ({ support, trigger }), plans = { daily: p(1, 2), weekly: p(90, 120), monthly: p(80, 120) } as any;
  assert.deepEqual(biggerLines(plans, [], false).map(x => [x.label, x.price]), [["weekly and monthly confirmation", 120], ["weekly support", 90], ["monthly support", 80]]);
  assert.deepEqual(biggerLines(plans, ["monthly"], true).map(x => x.label), ["W confirm", "W support"]); assert.deepEqual(biggerLines({ ...plans, monthly: null }, ["weekly"], false), []);
});
test("monthly bands come from finished months only", () => {
  for (const w of walks) {
    const M = monthly(w), done = M.length - 1, list = monthlyBands(M, done); if (!list.length) continue;
    const wild = [...M.slice(0, -1), { ...M[done], h: M[done].h * 3, l: M[done].l / 3 }]; assert.deepEqual(monthlyBands(wild, done), list);
    for (const z of list) { assert.ok(z.hi / z.lo <= 1 + MONTHLY_ZONES.width[1] + 1e-9); assert.ok(z.touches.every(t => t.time < M[done].d && t.value >= z.lo && t.value <= z.hi)); }
  }
  assert.deepEqual(monthlyBands([], 0), []);
});
test("the single line of a band is the average price of its turns", () => {
  for (const w of walks) for (const z of [...zoneStudy(w, "daily").list, ...zoneStudy(weekly(w), "weekly").list, ...monthlyBands(monthly(w), monthly(w).length)]) {
    assert.ok(Math.abs(z.average - z.touches.reduce((s, t) => s + t.value, 0) / z.turns) < 1e-9 && z.average >= z.lo - 1e-9 && z.average <= z.hi + 1e-9);
  }
});
test("the look-back limits the turns of the bands, starts on the full history and leaves the levels alone", () => {
  assert.deepEqual(readLook(null), FULL_HISTORY); assert.deepEqual(readLook("2,5,0"), { daily: 2, weekly: 5, monthly: 0 }); assert.deepEqual(readLook("7,x,-1"), FULL_HISTORY); assert.equal(writeLook(readLook("2,5,10")), "2,5,10");
  for (const w of walks) {
    const cut = 400, last = w.at(-1)!.d, at = (look?: string) => analyze({ symbol: "T.NS", name: "T", older: structuredClone(w.slice(0, cut)), bars: structuredClone(w.slice(cut)), asOf: `${last}T12:00:00Z`, adjustments: [] }, null, Date.parse(`${last}T12:00:00Z`), undefined, look == null ? undefined : readLook(look));
    const all = at(), short = at("1,0,0"), first = w[w.length - 251].d, whole = zoneStudy(w, "daily");
    assert.deepEqual(all.views.daily.zones.list, whole.list, "older prices count, and dates line up");
    assert.ok(short.views.daily.zones.list.every(z => z.touches.every(t => t.time >= first))); assert.deepEqual(short.views.weekly.zones.list, all.views.weekly.zones.list); assert.deepEqual(short.plans, all.plans);
    assert.ok(short.views.daily.zones.untested.includes("full price history") && !all.views.daily.zones.untested);
  }
});
test("another turn size changes the Patterns zones and says that the record is for the standard one, but leaves the card alone", () => {
  for (const w of walks) {
    const at = (daily: number, size = 0.2) => analyze({ symbol: "T.NS", name: "T", bars: structuredClone(w), asOf: `${w.at(-1)!.d}T12:00:00Z`, adjustments: [] }, null, Date.parse(`${w.at(-1)!.d}T12:00:00Z`), { daily, weekly: 0.1, monthly: size, failed: false });
    const a = at(0.06), b = at(0.15), past = (x: typeof a) => x.views.daily.zones.sections.at(-1)!.text;
    assert.notDeepEqual(a.views.daily.zones.list, b.views.daily.zones.list); assert.deepEqual(a.views.weekly.zones.list, b.views.weekly.zones.list);
    assert.deepEqual(a.plans, b.plans); assert.ok(!past(a).includes("measured with") && past(b).includes("measured with 6% turns, not the 15% set now"));
    const c = at(0.06, 0.08), M = monthly(w); assert.deepEqual(c.monthlyZones, monthlyBands(M, M.length - 1, 0.08)); assert.deepEqual([c.plans, c.views.daily.zones.list, c.views.weekly.zones.list], [a.plans, a.views.daily.zones.list, a.views.weekly.zones.list]);
  }
});
test("the charts keep a zone close to fuller ones and list four each side, while the levels table keeps the wider spacing", () => {
  // BSE daily, 30 Dec 2026: the four turns from 3,628 to 3,694 sat within 5% of the fuller zones around them.
  const P = [3882, 3850, 3914, 3631, 3671, 3628, 3694, 3439, 3400, 3420, 3430, 3450, 3460, 3480, 3132, 3200, 3235, 2800, 2810].map((p, i): Pivot => ({ t: i % 2 ? "H" : "L", i, p, seen: i }));
  const at = (apart?: number) => zonesFrom(P, 0.0333, DAILY_ZONES, apart), near = (Z: ReturnType<typeof at>) => Z.find(z => z.touches.length > 1 && z.lo > 3600 && z.hi < 3700);
  assert.equal(near(at()), undefined); assert.equal(near(at(CHART.apart))!.touches.length, 4);
  assert.equal(listed(at(CHART.apart), 3966).length, 3); assert.equal(listed(at(CHART.apart), 3966, CHART.shown).length, 4);
});
test("a single turn nearer than every zone is a level, and the major support is the next zone below", () => {
  const T = (t: "H" | "L", i: number, p: number): Pivot => ({ t, i, p, seen: i });
  // A later single high within a zone's spacing of the single low must not push it out.
  const Z = zonesFrom([T("H", 1, 300), T("L", 2, 298), T("L", 3, 250), T("H", 4, 252), T("L", 5, 378), T("H", 6, 350), T("H", 7, 440), T("H", 8, 520), T("H", 9, 522), T("H", 10, 560), T("H", 11, 562)], 0.06, WEEKLY_ZONES);
  const shown = listed(Z, 420), low = shown.filter(z => z.hi < 420).map(z => z.lo);
  assert.deepEqual(low, [378, 298, 250]); assert.deepEqual(shown.filter(z => z.lo > 420).map(z => z.lo).at(-1), 440);
  assert.ok(listed(Z, 379).some(z => z.lo === 378), "a single low stays however close price is");
  const l = cardLevels(420, 25, 0.03, 0, holdSupport(null, shown, 420), shown, shown, [], 0, 0);
  assert.deepEqual([l.support, l.major, l.trigger], [378, 298, 440]);
});
test("targets are the nearest past highs, before one is projected from the last fall", () => {
  // Hindustan Copper weekly, December 2026: 467 used to be skipped, because it stood within one ATR of an old low at 446.
  assert.deepEqual(pastHighs(402, 0.04, 100, [366, 402, 416, 467, 587, 618, 760]), { targets: [467, 587], projected: [false, false] });
  // One past high left: the second target adds 62% of the last fall. None left: 62% and 100% of it.
  assert.deepEqual(pastHighs(100, 0.03, 50, [90, 110]), { targets: [110, 141], projected: [false, true] });
  assert.deepEqual(pastHighs(100, 0.03, 50, [90, 101]), { targets: [131, 150], projected: [true, true] });
  // A tiny fall still leaves the targets apart.
  const flat = pastHighs(100, 0.04, 1, []).targets; assert.ok(flat[0] >= 104 - 1e-9 && flat[1] >= flat[0] * 1.04 - 1e-9);
  const bars = barsOf([100, 200, 150, 160, 190]), T = (t: "H" | "L", i: number, p: number): Pivot => ({ t, i, p, seen: i });
  assert.equal(lastFall(bars, 4, [T("L", 0, 100), T("H", 1, 200)], 0.1), 200 - Math.min(...bars.slice(2).map(b => b.l)));
  assert.equal(lastFall(barsOf([100, 180, 150, 200, 199]), 4, [T("L", 0, 100), T("H", 1, 180), T("L", 2, 150), T("H", 3, 200)], 0.1), 30);
});
test("no target skips a past high that is plainly above the level before it", () => {
  for (const w of walks) { const W = weekly(w); for (const [tf, B, weeks] of [["daily", w, []], ["weekly", W, []], ["monthly", monthly(w), W]] as const) {
    const l = levelsNow(B, tf, w.at(-1)!.c, [...weeks])!, highs = pivots(tf === "daily" ? w : W, tf === "daily" ? 0.06 : 0.1).filter(x => x.t === "H").map(x => x.p);
    assert.ok(!highs.some(h => (h > l.trigger * 1.04 && h < l.targets[0] - 1e-9) || (h > l.targets[0] * 1.04 && h < l.targets[1] - 1e-9)), tf);
  } }
});
test("price action at a zone: break, retest, failed break, bounce and rejection", () => {
  const names = (tail: number[]) => { const B = barsOf([...range, ...tail]); return zoneEvents(B, DAILY_ZONES, range.length).map(e => e.name); };
  assert.deepEqual(names([...leg(110, 124, 6)]), ["Broke above resistance"]);
  assert.deepEqual(names([...leg(110, 122, 6), 117]), ["Broke above resistance", "Failed breakout"]);
  assert.deepEqual(names([...leg(110, 97, 6)]), ["Broke below support"]);
  const touch = (end: Partial<Bar>, tail: number[] = []) => { const B = barsOf([...range, ...tail, 110]); Object.assign(B[B.length - 1], end); return zoneEvents(B, DAILY_ZONES, range.length).map(e => e.name); };
  assert.deepEqual(touch({ o: 123, l: 120.6, h: 124, c: 123.5 }, [...leg(110, 124, 6), 126, 123]), ["Broke above resistance", "Breakout retest held"]);
  assert.deepEqual(touch({ o: 109, l: 100.1, h: 111, c: 110 }), ["Bounced off support"]);
  assert.deepEqual(touch({ o: 111, h: 120.3, l: 109, c: 110 }), ["Turned back at resistance"]);
});
test("no look-ahead: zone events do not change when later bars arrive", () => {
  let seen = 0;
  for (const w of walks) {
    const full = zoneEvents(w, DAILY_ZONES, 210);
    for (const cut of [500, 900, 1300]) { const part = zoneEvents(w.slice(0, cut), DAILY_ZONES, 210); seen += part.length; assert.deepEqual(part, full.filter(e => e.i < cut)); }
  }
  assert.ok(seen > 100);
});
test("swing order: rising, falling, mixed and broken", () => {
  const P = (a: number[]) => a.map((p, i): Pivot => ({ t: i % 2 ? "H" : "L", i, p, seen: i }));
  const s = (a: number[], close: number) => { const x = structure(P(a), close); return x && [x.state, x.broken]; };
  assert.deepEqual(s([100, 110, 105, 120], 115), ["up", false]); assert.deepEqual(s([100, 110, 105, 120], 104), ["up", true]);
  assert.deepEqual(s([100, 120, 95, 110], 100), ["down", false]); assert.deepEqual(s([100, 120, 95, 110], 111), ["down", true]);
  assert.deepEqual(s([100, 110, 95, 120], 100), ["mixed", false]); assert.equal(s([100, 110], 105), null);
});
test("a breakout that price has fallen back from is marked", () => {
  let back = 0;
  for (const w of walks) for (let cut = 300; cut < 1500; cut += 40) for (const p of chartPatterns(w.slice(0, cut), DAILY)) {
    const c = w[cut - 1].c, wrong = p.stage === "confirmed" && (p.side === "up" ? c < p.level : c > p.level);
    assert.equal(p.back, wrong); if (wrong) { back++; assert.ok(slipBack(w.slice(0, cut), p)! > p.at); }
  }
  assert.ok(back > 0);
});
test("a drawn EMA starts at the simple average and needs enough history", () => {
  const line = emaLine([2, 4, 6, 10, 10], 3);
  assert.ok(line.slice(0, 2).every(Number.isNaN)); assert.deepEqual(line.slice(2), [4, 7, 8.5]);
  assert.ok(emaLine([1, 2], 3).every(Number.isNaN));
});
test("a price with no trades for over 10 days is flagged as old", () => {
  const h = { symbol: "TEST.NS", name: "Test", bars: series, asOf: new Date().toISOString(), adjustments: [] };
  const old = (days: number) => analyze(h, null, Date.parse(`${series.at(-1)!.d}T12:00:00+05:30`) + days * 864e5).warnings.some(w => w.startsWith("No trades in the feed"));
  assert.deepEqual([old(0), old(10), old(11)], [false, false, true]);
});
/** Bars that run in straight lines between the given prices, ten bars a leg. */
const route = (p: number[]) => barsOf([p[0], ...p.slice(1).flatMap((x, k) => Array.from({ length: 10 }, (_, j) => p[k] + ((x - p[k]) * (j + 1)) / 10))]);
const FIVE = { start: { p: 100 }, four: { p: 160 }, five: { i: 0, p: 200 } };
const abc = (f: typeof FIVE, ...p: number[]) => { const B = route(p); f = { ...f, five: { i: 0, p: p[0] > f.start.p ? B[0].h : B[0].l } }; return { B, f, c: correction(B, f, 0.08) }; };
test("A-B-C correction: each wave gets levels only after the one before it ends", () => {
  const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 2.5, `${x} is not near ${y}`);
  const a = abc(FIVE, 200, 170).c!; assert.equal(a.stage, "A"); assert.equal(a.a!.label, "A?"); near(a.zone[0], 161.8); near(a.zone[1], 138.2); assert.deepEqual([a.b, a.bZone, a.targets], [null, null, []]);
  const b = abc(FIVE, 200, 160, 176).c!; assert.equal(b.stage, "B"); near(b.bZone![0], 175.3); near(b.bZone![1], 191.4); assert.equal(b.targets.length, 0);
  // B gave back half of A, so C at 0.618 times A still passes the end of A and all three are kept.
  const c = abc(FIVE, 200, 160, 180, 163).c!; assert.equal(c.stage, "C"); assert.deepEqual(c.targets.map(t => t.k), [0.618, 1, 1.618]); near(c.targets[1].p, 140); near(c.back!, 0.5);
  assert.deepEqual(abc(FIVE, 200, 160, 190, 165).c!.targets.map(t => t.k), [1, 1.618]); // 0.618 would stop short of A
  const d = abc(FIVE, 200, 160, 180, 145, 162).c!; assert.equal(d.stage, "done"); assert.deepEqual([d.a, d.b, d.c].map(x => x!.label), ["A", "B", "C"]); near(d.c!.p, 145);
  assert.ok(abc(FIVE, 200, 160, 198, 170).c!.flat);
});
test("A-B-C correction: a small bounce stays inside A, and a move past wave 5 ends the reading", () => {
  const c = abc(FIVE, 200, 150, 164, 130).c!; assert.equal(c.stage, "A"); assert.ok(c.a!.p < 132);
  assert.equal(abc(FIVE, 200, 170, 215).c, null);
  // The first swing is far too small for the fall that follows, so all of it is A.
  const e = abc(FIVE, 200, 180, 196, 130, 142).c!; assert.equal(e.stage, "B"); assert.ok(e.a!.p < 132);
});
test("A-B-C correction after a fall is the mirror image", () => {
  const down = { start: { p: 200 }, four: { p: 130 }, five: { i: 0, p: 100 } }, c = abc(down, 100, 140, 120, 138).c!;
  assert.equal(c.dir, "up"); assert.equal(c.stage, "C"); assert.ok(c.targets.every(t => t.p > c.a!.p)); assert.ok(c.zone[0] > 100 && c.zone[1] > c.zone[0]);
});
test("A-B-C correction: rules hold on random prices", () => {
  const seen: Record<string, number> = {};
  for (const w of walks) for (let cut = 200; cut < 1500; cut += 25) {
    const B = w.slice(0, cut), big = bigPicture(B, 0.12, 750), r = big && bigCorrection(big, B, CORRECTION_SWINGS.daily); if (!r) continue;
    const { c } = r, s = c.dir === "down" ? 1 : -1; seen[c.stage] = (seen[c.stage] ?? 0) + 1;
    assert.ok(B.slice(c.from.i + 1).every(b => (s === 1 ? b.h <= c.from.p : b.l >= c.from.p)));
    if (c.b) { assert.ok(c.a!.i < c.b.i && (c.b.p - c.a!.p) * s > 0); }
    if (c.stage === "C" || c.stage === "done") assert.ok(c.back! >= 0.382);
    if (c.stage === "done") assert.ok((c.a!.p - c.c!.p) * s > 0 || c.c!.i > c.b!.i);
    for (const t of c.targets) assert.ok((c.a!.p - t.p) * s > 0);
  }
  assert.ok((seen.A ?? 0) > 0 && Object.keys(seen).length >= 3, JSON.stringify(seen));
});

test("pullback zone: shares, limits and states for waves 2 and 4", () => {
  const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 0.01, `${x} against ${y}`), bar = (l: number, h: number): Bar => ({ d: "2026-01-01", o: l, h, l, c: h, v: 1 });
  const two = (...B: Bar[]) => pullbackZone([bar(190, 200), ...B], { wave: 2, base: 100, from: { i: 0, p: 200, label: "" }, limit: 100 });
  const a = two(bar(170, 180))!; assert.equal(a.state, "ahead"); assert.equal(a.dir, "down"); near(a.zone[0], 161.8); near(a.zone[1], 121.4);
  assert.equal(two(bar(150, 180))!.state, "inside"); assert.equal(two(bar(115, 180))!.state, "past"); assert.equal(two(bar(99, 180)), null);
  // Wave 4 may not enter wave 1, so the limit cuts the zone short, or leaves none.
  const four = (limit: number) => pullbackZone([bar(190, 200)], { wave: 4, base: 100, from: { i: 0, p: 200, label: "" }, limit });
  near(four(110)!.zone[0], 176.4); near(four(110)!.zone[1], 150); near(four(165)!.zone[1], 165); assert.equal(four(180), null); assert.equal(four(176), null);
  const down = pullbackZone([bar(100, 110)], { wave: 2, base: 200, from: { i: 0, p: 100, label: "" }, limit: 200 })!; assert.equal(down.dir, "up"); near(down.zone[0], 138.2);
});
test("wave 5 targets: wave 1 sizes when they pass the end of wave 3, otherwise wave 4 sizes, which always do", () => {
  const a = wave5Targets(1, 50, 200, 170); assert.equal(a.by, "wave 1"); assert.deepEqual(a.targets.map(Math.round), [201, 220]);
  const b = wave5Targets(1, 5, 200, 160); assert.equal(b.by, "wave 4"); assert.deepEqual(b.targets.map(Math.round), [209, 225]);
  const c = wave5Targets(-1, 5, 100, 140); assert.equal(c.by, "wave 4"); assert.ok(c.targets.every(t => t < 100));
});
test("pullback zones and wave 5 targets hold on random prices", () => {
  const seen: Record<string, number> = {};
  for (const w of walks) for (let cut = 200; cut < 1500; cut += 25) {
    const B = w.slice(0, cut), b = bigPicture(B, 0.12, 750)!, z = bigPullback(b, B); if (!b) continue;
    if (b.four) { const s = b.dir === "up" ? 1 : -1; assert.ok(b.targets.length > 0 && b.targets.every(t => (t - b.confirm!) * s > 0)); }
    if (b.stage === "wave 1") assert.equal(z?.state, "ahead");
    for (const [x, name] of [[z, b.stage], ...elliott(B, 0.12).map(c => [countPullback(c, B), `swing ${c.stage}`] as const)] as const) {
      if (!x) continue; const s = x.dir === "down" ? 1 : -1; seen[name] = (seen[name] ?? 0) + 1;
      assert.ok((x.from.p - x.zone[0]) * s > 0 && (x.zone[0] - x.zone[1]) * s > 0 && (x.zone[1] - x.limit) * s >= -1e-9);
    }
  }
  for (const k of ["wave 1", "wave 2", "wave 3", "wave 4", "swing wave 2 forming", "swing wave 4 forming"]) assert.ok(seen[k] > 0, `${k}: ${JSON.stringify(seen)}`);
});

test("a stock listed under 14 weeks ago can be analysed", () => {
  // Real case: Sonaselection and SS Retail failed at 62 and 63 days, because a weekly ATR needs 14 finished weeks.
  for (const n of [60, 63, 66, 70, 75]) {
    const bars = Array.from({ length: n }, (_, i) => { const c = 100 * (1 + 0.18 * Math.sin(i / 5)), d = new Date(Date.UTC(2026, 8, 1) + Math.floor(i / 5) * 7 * 864e5 + (i % 5) * 864e5 - 864e5); return { d: d.toISOString().slice(0, 10), o: c, h: c * 1.02, l: c * 0.98, c, v: 1e6 }; });
    const last = bars[n - 1].d, a = analyze({ symbol: "NEW.NS", name: "New", asOf: `${last}T10:00:00.000Z`, bars, adjustments: [] }, null, Date.parse(`${last}T16:30:00+05:30`));
    assert.ok(a.plans.daily.support < a.price); assert.doesNotMatch(JSON.stringify(a), /NaN|undefined/);
  }
});
test("a saved view comes back as it was, and damaged ones fall back to the first view", () => {
  assert.deepEqual(readView(null), FIRST_VIEW); assert.deepEqual(readView("{oops"), FIRST_VIEW); assert.deepEqual(readView("7"), FIRST_VIEW); assert.deepEqual(readView("{}"), FIRST_VIEW);
  const mine = { tf: "weekly" as const, months: { daily: 36, monthly: 1200 }, look: readLook("2,5,0"), off: ["weekly", "20"], bands: false, single: false, fourth: true, log: false, tall: { daily: 135, weekly: 80, monthly: 100 } };
  assert.deepEqual(readView(writeView(mine)), mine);
  assert.equal(writeView({ ...mine, off: ["20", "weekly"], months: { monthly: 1200, daily: 36 } }), writeView(mine), "the order of clicks does not count as a change");
  assert.deepEqual(readView('{"tf":"hourly","months":{"daily":7},"look":"9","off":["x","50"]}'), { ...FIRST_VIEW, off: ["50"] });
});
test("the furthest support and resistance stay hidden until they are asked for, also in a view saved before", () => {
  const list = ["resistance", "resistance", "resistance", "resistance", "at price", "support", "support", "support", "support"].map((role, i) => ({ role, i }));
  assert.deepEqual(drawnZones(list, false).map(z => z.i), [1, 2, 3, 4, 5, 6, 7]); assert.deepEqual(drawnZones(list, true), list); assert.deepEqual(drawnZones(list.slice(1, 8), false), list.slice(1, 8)); assert.deepEqual(drawnZones([], false), []);
  assert.equal(readView('{"single":true}').fourth, false);
});
test("the height of the Levels chart stays within its limits, and one saved before it filled the window opens at 100%", () => {
  assert.deepEqual([10, 137.4, 9999, NaN].map(tallLimits), [50, 137, 200, 100]); assert.equal(tallPixels(100, 520), 520); assert.equal(tallPixels(80, 500), 400);
  assert.deepEqual([[860, 300], [844, 760], [1600, 300]].map(([h, top]) => fillHeight(h, top)), [520, HEIGHT, 900], "a phone keeps the least height");
  const at = (daily: number, weekly = daily, monthly = daily) => ({ daily, weekly, monthly });
  assert.deepEqual(readView('{"log":false}').tall, at(100)); assert.deepEqual(readView('{"tall":80}').tall, at(100));
  assert.deepEqual(readView('{"fill":130}').tall, at(130), "one height saved for all three timeframes still counts");
  assert.deepEqual(readView('{"fill":{"daily":9999,"weekly":70,"monthly":"x"}}').tall, at(200, 70, 100)); assert.deepEqual(readView('{"fill":null}').tall, at(100));
});
test("room below the Levels chart shows lower candles without moving a level", () => {
  const r = { minValue: 1979, maxValue: 4500 }, pane = 408, edge = 0.06;
  for (const log of [true, false]) {
    const to = (p: number) => (log ? Math.log(p) : p), y = (s: typeof r, h: number, p: number) => h * edge + ((to(s.maxValue) - to(p)) / (to(s.maxValue) - to(s.minValue))) * h * (1 - 2 * edge);
    const extra = roomBelow(r, 800, pane, log), z = scaleBelow(r, pane, extra, log); assert.ok(extra > 0);
    for (const p of [1979, 2551, 3966, 4333]) assert.ok(Math.abs(y(z, pane + extra, p) - y(r, pane, p)) < 1e-6);
    assert.ok(y(z, pane + extra, 800) <= pane + extra, "the lowest candle is in view"); assert.equal(roomBelow(r, 2000, pane, log), 0); assert.equal(scaleBelow(r, pane, 0, log), r);
  }
});
test("the Levels chart zooms in on the levels, and follows every candle once scrolled back", () => {
  const bars = Array.from({ length: 90 }, (_, i) => ({ low: 100 + i, high: 101 + i }));
  assert.deepEqual(closeScale(bars, [], { from: 0, to: 100 }), { minValue: 160, maxValue: 190 }, "the latest third of the candles");
  assert.deepEqual(closeScale(bars, [150, 195], { from: 0, to: 100 }), { minValue: 150, maxValue: 195 }, "and every near level");
  assert.deepEqual(closeScale(bars, [150, 195], { from: -5, to: 29.5 }), { minValue: 100, maxValue: 130 }, "scrolled back, the levels do not count");
  assert.equal(closeScale(bars, [], { from: -20, to: -2 }), null);
});
test("the charts add the nearest swing low when fuller zones pushed it out", () => {
  const low = (p: number, i = 1): Pivot => ({ t: "L", i, p, seen: i }), zone = (lo: number, hi: number) => ({ lo, hi, touches: [low(lo), low(hi)] });
  const picked = [zone(987, 1009), zone(877, 900), zone(780, 822)], add = (swings: Pivot[], price = 971, z = picked) => withNearestLow(z, swings, price, WEEKLY_ZONES).map(x => x.lo);
  assert.deepEqual(add([low(950), low(930), { ...low(960), t: "H" }]), [987, 950, 877, 780], "the nearest low goes between resistance and the first support, and highs do not count");
  assert.deepEqual(add([low(910)]), [987, 877, 780], "a low beside the first support is the same level");
  assert.deepEqual(add([low(950)], 940), [987, 877, 780], "a low above the price is not support"); assert.deepEqual(add([low(950)], 890), [987, 877, 780], "price inside a zone");
  assert.deepEqual(add([low(500)], 971, [zone(987, 1009)]), [987, 500], "no support at all");
  for (const w of walks) { const price = w[w.length - 1].c, plain = listed(zones(w, DAILY_ZONES, CHART.apart), price, CHART.shown).map(z => z.lo), extra = chartZones(w, DAILY_ZONES, price).filter(z => !plain.includes(z.lo));
    assert.ok(extra.length <= 1); for (const z of extra) assert.ok(z.lo < price && w.slice(z.touches[0].i + 1).every(b => b.c >= z.lo), "only a low that no later bar has closed below"); }
});
