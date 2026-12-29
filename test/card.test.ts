import assert from "node:assert/strict";
import { test } from "node:test";
import { adxSeries, atrSeries, type Bar, monthly, rsi, weekly } from "../lib/engine/indicators";
import { averages, edgeTouches, momentum, profile, rangeAt, reading, runCard, runner, SETTINGS, strength, swingAt, trendOf, volumeRatio, type Run, type Tf, type Zone } from "../lib/engine/card";
import { cards, patternHeights } from "../lib/card";

// Candles one point either side of a close that moves by at most one point have a true range of exactly 2, so every expected price below can be worked out by hand.
const date = (i: number) => new Date(Date.UTC(2020, 0, 1) + i * 864e5).toISOString().slice(0, 10);
const bar = (i: number, c: number, x: Partial<Bar> = {}): Bar => ({ d: date(i), o: c, h: c + 1, l: c - 1, c, v: 1000, ...x });
/** Closes that walk one point at a time through the given turning points. */
const walk = (...turns: number[]) => { const c = [turns[0]]; for (const t of turns.slice(1)) while (c[c.length - 1] !== t) c.push(c[c.length - 1] + Math.sign(t - c[c.length - 1])); return c.map((x, i) => bar(i, x)); };
const more = (B: Bar[], ...next: (number | Partial<Bar> & { c: number })[]) => next.reduce<Bar[]>((a, x) => [...a, typeof x === "number" ? bar(a.length, x) : bar(a.length, x.c, x)], B);
const near = (a: number | null | undefined, b: number, e = 1e-9) => assert.ok(a != null && Math.abs(a - b) <= e, `${a} is not ${b}`);
const run = (B: Bar[], volume = true, tf: Tf = "daily") => runCard(B, tf, volume)!;
const zone = (r: Run, p: number) => r.zones.find(z => z.lo <= p && z.hi >= p)!;
const random = (seed: number, n = 1500) => {
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647; let p = 100;
  return Array.from({ length: n }, (_, i) => { const o = p * (1 + (rnd() - 0.5) * 0.01), c = o * (1 + (rnd() - 0.49) * 0.045); p = c; return { d: date(i), o, c, h: Math.max(o, c) * (1 + rnd() * 0.012), l: Math.min(o, c) * (1 - rnd() * 0.012), v: 1e5 * (0.3 + rnd() * 2) }; });
};
const walks = [11, 23, 37, 41, 59, 73].map(s => random(s));
/** Down to a low of 99, up to a high of 131, back to a low of 114, then up to a close of 130. */
const RISE = walk(125, 100, 130, 115, 130);

test("ATR: the mean of 14 true ranges, then thirteen parts old and one part new", () => {
  const B = more(walk(100, 114), { c: 114, h: 124, l: 108 }), a = atrSeries(B); // 14 true ranges of 2, then one of 16
  near(a[14], 2); near(a[15], (13 * 2 + 16) / 14);
});
test("RSI and ADX: Wilder's smoothing", () => {
  const c = [100]; for (let i = 0; i < 14; i++) c.push(c[i] + (i % 2 ? -1 : 1)); c.push(c[14] + 1);
  const r = rsi(c); near(r[14], 50); near(r[15], 100 - 100 / (1 + (0.5 * 13 + 1) / (0.5 * 13)));
  near(adxSeries(walk(100, 160)).value.at(-1), 100); // every move is up, so the directional index is 100 throughout
});
test("swing: higher than every candle on the left, not lower than any on the right", () => {
  const h = (a: number[]) => swingAt(a.map((x, i) => bar(i, x)), 2, 2).high;
  assert.deepEqual([h([1, 2, 3, 2, 1]), h([1, 2, 3, 3, 1]), h([1, 3, 3, 2, 1]), h([1, 2, 3, 4, 1])], [true, true, false, false]);
  assert.deepEqual(swingAt([bar(0, 1), bar(1, 2), bar(2, 3), bar(3, 2)], 2, 2), { high: false, low: false }, "one candle on the right is missing");
});
test("a swing is known only when the candles on its right have closed, and carries its reaction in ATRs", () => {
  const r = run(RISE), high = r.swings.find(x => x.side === "high" && x.p === 131)!;
  assert.deepEqual([high.i, high.seen], [55, 60]); near(high.atr, 2); near(high.reaction, (131 - 114) / 2);
  assert.ok(!run(RISE.slice(0, 60)).swings.some(x => x.p === 131));
});
test("zone: a quarter ATR each side, and levels within half an ATR become one", () => {
  const z = zone(run(RISE), 131); near(z.lo, 130.5); near(z.hi, 131.5); near(z.ref, 131);
  const near1 = run(walk(125, 100, 130, 100, 131, 100)), one = zone(near1, 131); // highs of 131 and 132, half an ATR apart
  assert.equal(one.swings.length, 2); near(one.ref, 131.5); near(one.lo, 130.5); near(one.hi, 132.5);
  const far = run(walk(125, 100, 130, 100, 132, 100)); assert.notEqual(zone(far, 131), zone(far, 133));
});
test("range: least length, greatest height and two touches of each edge", () => {
  const s = SETTINGS.daily, box = walk(110, 118, 110, 118, 110), i = box.length - 1;
  assert.deepEqual(rangeAt(box, i, 2, 0, s), { lo: 109, hi: 119, start: 0 });
  assert.equal(rangeAt(box, i, 1.2, 0, s), null, "10 points is over 8 ATR"); assert.equal(rangeAt(walk(110, 118, 110), 16, 2, 0, s), null, "one touch of the top");
  assert.equal(edgeTouches(box, 0, i, 109, 119, 1), "DUDUD");
});
test("primary support is the nearest one below, major support the strongest class below it", () => {
  const r = run(walk(125, 90, 120, 100, 125, 112, 122)), { one, two } = r.supports(); // lows of 89, 99 and 111
  near(one!.ref, 111); assert.ok(two && [89, 99].includes(Math.round(two.ref)));
  const c = r.B[r.i].c, below = r.zones.filter(z => z.role === "support" && z.hi < one!.lo), rank = (z: Zone) => ["Strong", "Moderate", "Weak", "Unconfirmed"].indexOf(strength(z, r.i, r.s));
  assert.ok(one!.hi < c && rank(two!) === Math.min(...below.map(rank)));
});
test("strength counts a major reaction, a range edge and two successful tests", () => {
  const z = (reaction: number, range: boolean, held: number) => ({ swings: [{ i: 0, reaction }], range, held }) as unknown as Zone, s = SETTINGS.daily, k = (...a: [number, boolean, number]) => strength(z(...a), 100, s);
  assert.deepEqual([k(4, true, 2), k(4, true, 0), k(4, false, 2), k(4, false, 0), k(2, false, 0), k(0.5, false, 0)], ["Strong", "Moderate", "Moderate", "Weak", "Weak", "Unconfirmed"]);
  assert.equal(strength(z(2, false, 0), 5, s), "Unconfirmed", "the reaction is still being measured");
});
test("support goes only with a close below the zone, and then resists", () => {
  const B = walk(125, 100, 120, 101), wick = more(B, { c: 101, l: 97 }), gone = more(B, 100, 99, 98); // the zone is 98.5 to 99.5
  assert.equal(zone(run(wick), 99).role, "support"); assert.equal(zone(run(gone), 99).role, "resistance");
});
test("breakout: attempt, first close, then confirmed by a second close", () => {
  const status = (B: Bar[], volume = true) => reading(run(B, volume)); // the zone's top is 131.5, and the buffer a tenth of an ATR of 2
  assert.equal(status(more(RISE, { c: 131, h: 133 })).status, "Intraday breakout attempt");
  assert.equal(status(more(RISE, 131, { c: 131.6, h: 132, l: 130.5 })).status, "Intraday breakout attempt", "inside the buffer");
  const first = status(more(RISE, 131, 132)); assert.deepEqual([first.status, first.targetStatus], ["Closing-price breakout", "Not activated"]);
  const two = run(more(RISE, 131, 132, 133)); assert.deepEqual([reading(two).status, reading(two).targetStatus, zone(two, 131).breakout!.route], ["Confirmed breakout", "Activated", "A"]);
  const back = status(more(RISE, 131, 132, 131)); assert.deepEqual([back.status, back.targetStatus], ["Failed breakout", "Invalidated"]);
});
test("one close confirms only half an ATR above and on 1.5 times the volume before it", () => {
  const at = (c: number, v: number, volume = true) => reading(run(more(RISE, 131, { c, h: c + 1, l: 131, o: 131, v }), volume)).status;
  assert.deepEqual([at(133, 1500), at(133, 1400), at(132, 5000)], ["Confirmed breakout", "Closing-price breakout", "Closing-price breakout"]);
  assert.equal(at(133, 1500, false), "Closing-price breakout", "an index has no volume to confirm with");
  near(volumeRatio(more(RISE, { c: 131, v: 3000 }), RISE.length), 3); // the average leaves out the candle itself
});
test("retest: back at the zone, defended, recovered or failed", () => {
  const B = more(RISE, 131, 132, 133, 134, 133), s = (...x: Parameters<typeof more>[1][]) => reading(run(more(B, ...x))).status;
  assert.equal(s(), "Retest pending"); assert.equal(s(132), "Retest in progress");
  assert.equal(s(132, { c: 131.4, o: 130.9, h: 131.6, l: 130.4 }), "Support defence observed");
  assert.equal(s(132, { c: 134, o: 132, l: 131.5, h: 134.5 }), "Successful retest", "closes above the high before it");
  assert.equal(s(132, { c: 131, o: 132 }, { c: 132.5, o: 131, h: 132.6, l: 130.8 }), "Successful retest", "a bullish engulfing candle");
  assert.equal(s(132, 131, 130), "Failed breakout");
});
test("targets: Fibonacci extensions of the last rise when no resistance is left", () => {
  const { targets } = reading(run(more(RISE, 131, 132, 133))), [t1, t2] = targets.picked; // A 99, B 131, C 114
  assert.deepEqual([t1!.method, t2!.method], ["Fibonacci", "Fibonacci"]); near(t1!.p, 114 + 1.272 * 32); near(t2!.p, 114 + 1.618 * 32);
});
test("targets: half and all of a range's height", () => {
  const r = run(more(walk(80, 118, 110, 118, 110, 118), 119, 120, 121)), [t1, t2] = reading(r).targets.picked; // the candle that entered the range has a low of 108
  assert.deepEqual([r.ranges[0].lo, r.ranges[0].hi], [108, 119]);
  assert.deepEqual([t1!.method, t2!.method], ["range height", "range height"]); near(t1!.p, 119 + 5.5); near(t2!.p, 119 + 11);
});
test("targets: past resistance first, a calculated one only for what is missing", () => {
  const { targets } = reading(run(more(walk(120, 150, 100, 130, 115, 130), 131, 132, 133))), [t1, t2] = targets.picked; // an old high of 151
  assert.deepEqual([t1!.method, t1!.p, t2!.method], ["past resistance", 151, "Fibonacci"]); assert.ok(t2!.lo > t1!.hi);
});
test("a target is reached by a high, and a failed breakout cancels the rest", () => {
  const up = more(RISE, 131, 132, 133), hit = walk(133, 154).slice(1).map(b => b.c);
  assert.equal(reading(run(more(up, ...hit))).targetStatus, "T1 achieved"); // a high of 155 passes 154.70
  assert.equal(run(more(up, 132, 131, 130)).plan!.ended, "failed");
});
test("averages count as support only below the price, flat or rising, near and with a past reaction", () => {
  const up = averages(run(walk(100, 150, 140, 160, 150, 165, 158)));
  assert.ok(up.every(a => a.role !== "resistance" || a.value > 158)); assert.ok(averages(run(walk(200, 100))).every(a => a.role === null), "price never came back to them");
});
test("volume profile: the most traded price, on a fixed window, and none for an index", () => {
  const B = [...walk(100, 130)]; for (let i = 0; i < 40; i++) B.push(bar(B.length, 130, { v: 5000 }));
  const p = profile(run(B))!; assert.ok(p.poc > 129 && p.poc < 131); assert.equal(profile(run(B, false)), null); assert.equal(p.to - p.from, B.length - 1);
});
test("trend and momentum wording", () => {
  assert.equal(trendOf(run(walk(100, 130, 115, 145, 130, 160))).trend, "Uptrend"); assert.equal(trendOf(run(walk(160, 130, 145, 115, 130, 100))).trend, "Downtrend");
  const m = momentum(run(walk(100, 160))); assert.deepEqual([m.rsi.text, m.adx!.text], ["Overbought", "Stronger trend"]);
});
test("no look-ahead: what the engine says about a bar does not change when later bars arrive", () => {
  const plain = (r: Run) => JSON.stringify([r.i, r.zones, r.swings, r.ranges, r.plan, reading(r)]);
  for (const w of walks.slice(0, 3)) for (const [tf, B] of [["daily", w], ["weekly", weekly(w)], ["monthly", monthly(w)]] as const) {
    const all = patternHeights(B, tf), long = runner(B, tf, true, all), jump = Math.ceil(B.length / 8);
    for (let i = 0; i < B.length; i++) { long.step(); if (i % jump || i + 1 < SETTINGS[tf].least) continue; const past = B.slice(0, i + 1); assert.equal(plain(long), plain(runCard(past, tf, true, patternHeights(past, tf))!), `${tf} bar ${i}`); }
  }
});
test("on random prices, levels stay in order and support falls only after a close below it", () => {
  let seen = 0;
  for (const w of walks) for (const [tf, B] of [["daily", w], ["weekly", weekly(w)], ["monthly", monthly(w)]] as const) {
    const r = runner(B, tf); let before: number | null = null;
    for (let i = 0; i < B.length; i++) {
      r.step(); const { one, two } = r.supports(), c = B[i].c, x = reading(r), [t1, t2] = x.targets.picked;
      if (one) assert.ok(one.lo <= c); if (one && two) assert.ok(two.hi < one.lo);
      if (before != null && c >= before) { seen++; assert.ok(one && one.hi >= before, `${tf} bar ${i}`); }
      if (t1 && x.zone) assert.ok(t1.p > (x.followed?.hi ?? x.zone.lo)); if (t1 && t2) assert.ok(t2.lo > t1.hi && t2.p > t1.p);
      before = one?.lo ?? null;
    }
  }
  assert.ok(seen > 5000);
});
test("the card: an unfinished candle moves no level, and each timeframe is read alone", () => {
  const w = walks[1], done = { daily: w.length, weekly: weekly(w).length, monthly: monthly(w).length - 1 }, a = cards(w, done)!, last = w[w.length - 1];
  const next = [...w, bar(w.length, last.c * 0.5)], b = cards(next, done); // a crash today, not yet closed
  for (const tf of ["daily", "monthly"] as const) for (const k of ["s1", "s2", "breakout", "t1", "t2"] as const) assert.equal(a[tf]![k]?.ref, b[tf]![k]?.ref);
  assert.equal(b.daily!.s1!.status, "Price below it now");
  const young = w.slice(-100), few = cards(young, { daily: 100, weekly: weekly(young).length, monthly: monthly(young).length }); assert.ok(few.daily && !few.weekly && !few.monthly);
});
test("the card: a daily close under a monthly support weakens it, and only the month's close ends it", () => {
  const w = walks[2], M = monthly(w), done = { daily: w.length, weekly: weekly(w).length, monthly: M.length - 1 }, s1 = cards(w, done).monthly!.s1!;
  const day = [...w, bar(w.length, s1.lo * 0.99)], x = cards(day, { ...done, daily: day.length }).monthly!.s1!;
  assert.deepEqual([x.ref, x.status], [s1.ref, "Weakening"]);
});
