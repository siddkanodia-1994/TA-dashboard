import assert from "node:assert/strict";
import { test } from "node:test";
import { daily, latest, missing } from "../lib/scan";

const DAY = "2026-12-24", at = (ist: string) => new Date(`${DAY}T${ist}:00+05:30`);
const companies = Array.from({ length: 20 }, (_, k) => ({ symbol: `S${k}.NS`, name: `S${k}`, cap: 1000, on: DAY }));
const bars = Array.from({ length: 200 }, (_, k) => { const c = 100 + 20 * Math.sin(k / 15); return { d: new Date(Date.parse(DAY) - (199 - k) * 864e5).toISOString().slice(0, 10), o: c, h: c + 1, l: c - 1, c, v: 1000 }; });
/** A feed where the first `broken` companies fail; `late` drops the latest day for every company but the probe. */
const feed = (broken = 0, late = false) => async (symbol: string) => {
  if (companies.slice(0, broken).some(c => c.symbol === symbol)) throw new Error("429");
  return { symbol, name: symbol, bars: late && symbol !== "RELIANCE.NS" ? bars.slice(0, -1) : bars, asOf: `${DAY}T10:00:00.000Z`, adjustments: [] };
};
const store = () => {
  const rows: Record<string, unknown> = {}; let free = true;
  return { rows, lock() { free = false; }, query: async (q: string, v: any[] = []) => {
    if (q.includes("advisory")) return { rows: [{ ok: free }] };
    if (q.startsWith("insert")) rows[v[0]] ??= JSON.parse(v[1]);
    if (q.startsWith("select 1")) return { rows: v[0] in rows ? [1] : [] };
    if (q.startsWith("select list")) { const k = Object.keys(rows).sort().at(-1); return { rows: k ? [{ list: rows[k] }] : [] }; }
    return { rows: [] };
  } } as any;
};
test("a day is saved once, after the close", async () => {
  const db = store();
  assert.equal(await latest(db), null);
  assert.equal((await daily(db, at("15:45"), feed(), companies)).status, "market open");
  assert.deepEqual(Object.keys(db.rows), []);
  assert.deepEqual(await daily(db, at("17:00"), feed(), companies).then(r => [r.status, r.scanned, r.failed]), ["saved", 20, 0]);
  assert.equal((await daily(db, at("17:30"), feed(), companies)).status, "already saved");
  assert.equal((await latest(db))!.asOf, DAY);
});
test("a poor scan is not saved, a few failures are accepted", async () => {
  const db = store();
  assert.equal((await daily(db, at("17:00"), feed(3), companies)).status, "too many failures");
  assert.equal((await daily(db, at("17:00"), feed(0, true), companies)).status, "too many failures", "the day's prices are not out yet");
  assert.deepEqual(Object.keys(db.rows), []);
  assert.deepEqual(await daily(db, at("17:00"), feed(2), companies).then(r => [r.status, r.failed]), ["saved", 2]);
});
test("two scans never run together, and without a database nothing is saved", async () => {
  const db = store(); db.lock();
  assert.equal((await daily(db, at("17:00"), feed(), companies)).status, "running");
  assert.equal((await daily(null, at("17:00"), feed(), companies)).status, "not saved");
});
test("a missing day is reported only after the second scan, and holidays are not missing", () => {
  const closes = [{ d: "2026-12-23" }, { d: DAY }], t = (ist: string) => at(ist).getTime();
  assert.equal(missing("2026-12-23", closes, t("20:00")), null, "the second scan may still be running");
  assert.equal(missing("2026-12-23", closes, t("20:30")), DAY);
  assert.equal(missing(DAY, closes, t("23:00") + 864e5), null, "the next day was a holiday");
  assert.equal(missing(DAY, [], t("23:00")), null, "no warning when the index cannot be read");
});
