import assert from "node:assert/strict";
import { test } from "node:test";
import { follow, lastMonth, runScore, score, WAIT, type Call } from "../lib/score";

const START = Date.parse("2026-12-01");
/** Bars from closes, one a day, each reaching half a rupee either side. */
const bars = (...c: number[]) => c.map((x, k) => ({ d: new Date(START + k * 864e5).toISOString().slice(0, 10), o: x, h: x + 0.5, l: x - 0.5, c: x, v: 1 }));
const levels: Call = { kind: "levels", symbol: "A.NS", name: "A", group: "13", date: "2026-12-01", price: 100, up: true, confirm: 105, fail: 95, target: 115 };
const wave: Call = { ...levels, kind: "wave3", group: "up", target: null };
const got = (c: Call, ...x: number[]) => { const r = follow(c, bars(...x))!; return [r.outcome, r.on]; };

test("levels need a close above confirmation, then target 1 before support", () => {
  assert.deepEqual(got(levels, 100, 106, 110, 115), ["hit", "2026-12-04"]);
  assert.deepEqual(got(levels, 100, 106, 100, 94), ["failed", "2026-12-04"]);
  assert.deepEqual(got(levels, 100, 94, 120), ["never confirmed", "2026-12-02"]);
  assert.deepEqual(got(levels, 100, 101), ["waiting", null]);
  assert.deepEqual(got(levels, 100, 106, 107), ["open", null]);
  assert.equal(follow(levels, bars(...Array(WAIT.levels + 2).fill(100)))!.outcome, "never confirmed");
  const r = follow(levels, bars(100, 106, 116))!; assert.ok(Math.abs(r.chance! - 11 / 20) < 1e-9, "odds are measured from the close above confirmation");
});
test("wave 3 works both ways, and a bar touching both levels fails", () => {
  assert.deepEqual(got(wave, 100, 106), ["hit", "2026-12-02"]);
  assert.deepEqual(got({ ...wave, up: false, confirm: 95, fail: 105 }, 100, 94), ["hit", "2026-12-02"]);
  assert.deepEqual(got({ ...wave, up: false, confirm: 95, fail: 105 }, 100, 106), ["failed", "2026-12-02"]);
  const wide = bars(100, 100); wide[1].h = 110; wide[1].l = 90; assert.equal(follow(wave, wide)!.outcome, "failed");
  assert.equal(follow(wave, bars(...Array(WAIT.wave3 + 2).fill(100)))!.outcome, "expired");
});
test("a later split does not change the result", () => {
  assert.deepEqual(got(levels, 50, 53, 55, 57.5), ["hit", "2026-12-04"]);
});
test("a running call is not counted again, and only prices up to the month's end are used", () => {
  const again = { ...levels, date: "2026-12-02", price: 101 }, prices = new Map([["A.NS", bars(100, 101, 106, 116, ...Array(30).fill(116), 90)]]);
  const s = score("2026-12", [again, levels], prices);
  assert.deepEqual([s.tallies.length, s.tallies[0].n, s.tallies[0].hit, s.decided.length], [1, 1, 1, 1]);
  const after = { ...levels, date: "2026-12-06", price: 116, confirm: 120, fail: 100, target: 130 };
  assert.deepEqual(score("2026-12", [levels, after], prices).tallies[0].open, 1, "the fall in January is not known yet");
  assert.equal(score("2027-01", [levels, after], prices).tallies[0].neverConfirmed, 1);
  assert.equal(score("2026-12", [{ ...levels, symbol: "B.NS" }], prices).unread, 1);
});
test("a month is saved once, and not when many prices fail", async () => {
  const store = () => { const rows: Record<string, any> = {}; return { rows, query: async (q: string, v: any[] = []) => {
    if (q.includes("advisory")) return { rows: [{ ok: true }] };
    if (q.includes("to_regclass")) return { rows: [{ t: v[0] === "wave3_scans" ? null : v[0] }] };
    if (q.startsWith("select 1")) return { rows: v[0] in rows ? [1] : [] };
    if (q.startsWith("insert")) rows[v[0]] = JSON.parse(v[1]);
    if (q.includes("from calls")) return { rows: v[0] >= "2026-12" ? [{ symbol: "A.NS", name: "A", rules_version: 13, d: "2026-12-01", price: 100, trigger_level: 105, support: 95, target1: 115 }] : [] };
    return { rows: [] };
  } } as any; };
  const jan = new Date("2027-01-01T14:30:00Z"), ok = async () => ({ bars: bars(100, 106, 116) }), bad = async () => { throw new Error("429"); };
  assert.equal(lastMonth(jan), "2026-12"); assert.equal(lastMonth(new Date("2026-12-31T19:00:00Z")), "2026-12", "already January in India");
  const db = store();
  assert.equal((await runScore(db, new Date("2026-12-29T10:00:00Z"), ok)).status, "no calls");
  assert.equal((await runScore(db, jan, bad)).status, "too many failures"); assert.deepEqual(Object.keys(db.rows), []);
  assert.equal((await runScore(db, jan, ok)).status, "saved"); assert.equal(db.rows["2026-12"].tallies[0].hit, 1);
  assert.equal((await runScore(db, jan, ok)).status, "already saved");
});
