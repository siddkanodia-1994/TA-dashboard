import assert from "node:assert/strict";
import { test } from "node:test";
import { DAILY_ZONES, MONTHLY_ZONES, WEEKLY_ZONES } from "../lib/engine/zones";
import { checkTurns, FIXED, percent } from "../lib/turn-sizes";
import { change, isOwner, readTurns } from "../lib/turns";

const KEY = "a-long-owner-key";
const store = () => {
  const rows: number[][] = []; let made = false, wide = false, ended = 0;
  return { rows, ended: () => ended, end: async () => { ended++; }, query: async (q: string, v: any[] = []) => {
    if (q.startsWith("create")) made = true; if (q.startsWith("alter")) wide = true; if (q.startsWith("insert")) { assert.ok(v.length < 3 || wide); rows.push(v); }
    if (q.includes("to_regclass")) return { rows: [{ t: made ? "turn_sizes" : null }] };
    return { rows: q.startsWith("select *") && rows.length ? [{ daily: rows.at(-1)![0], weekly: rows.at(-1)![1], ...(wide && { monthly: rows.at(-1)![2] ?? null }) }] : [] };
  } } as any;
};
test("the standard sizes are the ones the summary card and the past records use", () => {
  assert.deepEqual(FIXED, { daily: DAILY_ZONES.swing, weekly: WEEKLY_ZONES.swing, monthly: MONTHLY_ZONES.swing }); assert.equal(percent(0.075), "7.5"); assert.equal(percent(0.1), "10");
});
test("only the right key is the owner, and without a long key set nobody is", () => {
  assert.equal(isOwner(KEY, KEY), "yes");
  for (const x of ["", "a-long-owner-keY", undefined, null, 0, {}, [KEY]]) assert.equal(isOwner(x, KEY), "no");
  for (const want of [undefined, "", "short"]) assert.equal(isOwner(want, want), "not set up");
});
test("a stranger never reaches the database, and the owner's numbers are saved", async () => {
  const db = store(); let opened = 0; const connect = async () => { opened++; return db; };
  assert.equal((await change({ daily: 5, weekly: 12, monthly: 15, key: "wrong" }, connect, KEY)).status, 403);
  assert.equal((await change({ daily: 5, weekly: 12, monthly: 15 }, connect, KEY)).status, 403); assert.equal((await change(null, connect, KEY)).status, 403);
  assert.equal((await change({ daily: 5, weekly: 12, monthly: 15, key: "" }, connect, undefined)).status, 503);
  assert.equal((await change({ daily: 0, weekly: 12, monthly: 15, key: KEY }, connect, KEY)).status, 400); assert.equal(opened, 0);
  assert.deepEqual(await readTurns(db), FIXED);
  assert.deepEqual(await change({ daily: 7.5, weekly: 12, monthly: 15, key: KEY }, connect, KEY), { status: 200, turns: { daily: 0.075, weekly: 0.12, monthly: 0.15 } });
  assert.deepEqual(await readTurns(db), { daily: 0.075, weekly: 0.12, monthly: 0.15 }); assert.equal(db.ended(), 1);
  assert.equal((await change({ daily: 6, weekly: 10, monthly: 20, key: KEY }, async () => null, KEY)).status, 503, "a preview has no database");
});
test("numbers saved before there was a monthly one keep working", async () => {
  const db = store(); await db.query("create table"); await db.query("insert", [0.05, 0.1]);
  assert.deepEqual(await readTurns(db), { daily: 0.05, weekly: 0.1, monthly: FIXED.monthly });
  await change({ daily: 5, weekly: 10, monthly: 15, key: KEY }, async () => db, KEY); assert.deepEqual(await readTurns(db), { daily: 0.05, weekly: 0.1, monthly: 0.15 });
});
test("numbers outside the limits are refused", () => {
  assert.deepEqual(checkTurns({ daily: 2, weekly: 40, monthly: 5 }), { daily: 0.02, weekly: 0.4, monthly: 0.05 });
  for (const x of [{ daily: 1.9, weekly: 10, monthly: 20 }, { daily: 6, weekly: 41, monthly: 20 }, { daily: 6, weekly: 10, monthly: 61 }, { daily: 6, weekly: 10 }, { daily: "6", weekly: 10, monthly: 20 }, { daily: NaN, weekly: 10, monthly: 20 }, { daily: 6 }, null]) assert.equal(typeof checkTurns(x), "string");
});
