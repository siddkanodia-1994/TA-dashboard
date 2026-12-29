import assert from "node:assert/strict";
import { test } from "node:test";
import type { Analysis } from "../lib/analyze";
import { isProvisional, saveCall } from "../lib/calls";

const at = (ist: string) => new Date(`2026-12-24T${ist}:00+05:30`);
const call = {
  symbol: "TEST.NS", name: "Test", lastBar: "2026-12-24", asOf: "2026-12-24T09:00:00.000Z", price: 100, state: "Uptrend",
  cards: { daily: { breakout: { hi: 105 }, s1: { lo: 95 }, t1: { ref: 115 }, t2: null, rr: 2 } },
  recent: [
    { name: "Hammer", date: "2026-12-24", close: 100, stop: 96, bearish: false },
    { name: "Death cross", date: "2026-12-22", close: 98, stop: null, bearish: true },
  ],
} as unknown as Analysis;
const save = async (now: Date) => {
  const rows: any[][] = [];
  await saveCall({ query: async (_: string, v: any[]) => { rows.push(v); } } as any, call, now);
  return rows;
};
test("a bar is provisional until 16:00 IST on its own day", () => {
  assert.equal(isProvisional("2026-12-24", at("15:59")), true);
  assert.equal(isProvisional("2026-12-24", at("16:00")), false);
  assert.equal(isProvisional("2026-12-23", at("10:00")), false);
});
test("during the session only the current bar's signal is provisional", async () => {
  const [view, hammer, cross] = await save(at("11:00"));
  assert.deepEqual([view[2], hammer[3], cross[3]], [true, true, false]);
});
test("after the close the call and all signals are final", async () => {
  const [view, hammer, cross] = await save(at("18:00"));
  assert.deepEqual([view[2], hammer[3], cross[3]], [false, false, false]);
});
test("the log keeps the prices a close must pass, and leaves out a level that does not exist", async () => {
  const [view] = await save(at("18:00")); assert.deepEqual(view.slice(8), [105, 95, 115, null, 2]);
});
