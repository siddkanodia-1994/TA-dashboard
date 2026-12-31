import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEdit, isSymbol, MOST, readList, type Sector } from "../lib/sector-list";
import { edit, readSectors } from "../lib/sectors";

const KEY = "a-long-owner-key", two: Sector[] = [{ name: "Banks", stocks: ["SBIN.NS"] }, { name: "Themes", stocks: [] }];
const store = () => {
  const rows: string[] = [], log: string[] = []; let made = false;
  return { rows, log, end: async () => { log.push("end"); }, query: async (q: string, v: any[] = []) => {
    log.push(q.split(" ")[0]); if (q.startsWith("create")) made = true; if (q.startsWith("insert")) rows.push(v[0]);
    if (q.includes("to_regclass")) return { rows: [{ t: made ? "sector_lists" : null }] };
    return { rows: q.startsWith("select sectors") && rows.length ? [{ sectors: JSON.parse(rows.at(-1)!) }] : [] };
  } } as any;
};
test("sectors and stocks can be added, renamed and removed, and a stock can be in two sectors", () => {
  assert.deepEqual(applyEdit(two, { op: "create", name: "  Capital   goods " }), [...two, { name: "Capital goods", stocks: [] }]);
  assert.deepEqual(applyEdit(two, { op: "add", name: "Themes", symbol: "SBIN.NS" }), [two[0], { name: "Themes", stocks: ["SBIN.NS"] }]);
  assert.deepEqual(applyEdit(two, { op: "remove", name: "Banks", symbol: "SBIN.NS" }), [{ name: "Banks", stocks: [] }, two[1]]);
  assert.deepEqual(applyEdit(two, { op: "rename", name: "Banks", to: "BANKS" }), [{ name: "BANKS", stocks: ["SBIN.NS"] }, two[1]]);
  assert.deepEqual(applyEdit(two, { op: "delete", name: "Banks" }), [two[1]]); assert.equal(two[0].stocks.length, 1, "the old list is untouched");
});
test("an edit that makes no sense is refused with a reason", () => {
  const full = [{ name: "Full", stocks: Array.from({ length: MOST.stocks }, (_, k) => `A${k}.NS`) }];
  for (const e of [{ op: "create", name: " " }, { op: "create", name: "banks" }, { op: "create", name: "x".repeat(41) }, { op: "rename", name: "Banks", to: "themes" }, { op: "rename", name: "Banks" }, { op: "add", name: "Banks", symbol: "SBIN.NS" }, { op: "add", name: "Banks", symbol: "AAPL" }, { op: "add", name: "Gone", symbol: "TCS.NS" }, { op: "wipe", name: "Banks" }, { op: "create" }, null] as any[]) assert.equal(typeof applyEdit(two, e), "string", JSON.stringify(e));
  assert.equal(typeof applyEdit(full, { op: "add", name: "Full", symbol: "TCS.NS" }), "string");
});
test("a list kept in the browser is checked before it is used", () => { assert.deepEqual(readList(JSON.stringify(two)), two); assert.ok(isSymbol("NAM-INDIA.NS") && isSymbol("^NSEI") && !isSymbol("nam.ns")); for (const x of [null, "", "{}", "[1]", '[{"name":"A","stocks":["<b>"]}]']) assert.equal(readList(x), null); });
test("only the owner changes the saved sectors, and each edit builds on the newest list", async () => {
  const db = store(); let opened = 0; const connect = async () => { opened++; return db; };
  assert.equal((await edit({ edit: { op: "create", name: "Banks" }, key: "wrong" }, connect, KEY)).status, 403); assert.equal((await edit(null, connect, KEY)).status, 403);
  assert.equal((await edit({ edit: { op: "create", name: "Banks" }, key: "" }, connect, undefined)).status, 503); assert.equal(opened, 0);
  assert.deepEqual(await readSectors(db), []);
  assert.equal((await edit({ edit: { op: "create", name: "Banks" }, key: KEY }, connect, KEY)).status, 200);
  assert.equal((await edit({ edit: { op: "add", name: "Banks", symbol: "SBIN.NS" }, key: KEY }, connect, KEY)).status, 200);
  assert.deepEqual(await readSectors(db), [{ name: "Banks", stocks: ["SBIN.NS"] }]);
  assert.equal((await edit({ edit: { op: "create", name: "Banks" }, key: KEY }, connect, KEY)).status, 400); assert.equal(db.rows.length, 2); assert.deepEqual(db.log.slice(-2), ["rollback", "end"]);
  assert.equal((await edit({ edit: { op: "create", name: "IT" }, key: KEY }, async () => null, KEY)).status, 503, "a preview has no database");
});
