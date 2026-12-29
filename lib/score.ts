import { Client } from "pg";
import type { Bar } from "./engine/indicators";
import { history } from "./data";
import type { Wave3List } from "./wave3";
// The monthly score of what the dashboard said: saved daily levels and saved wave 3 lists, followed on real prices.
// Each month is scored once, from prices up to its last day, and never changed.
/** Trading days a call is followed, as in the backtests: levels first wait this long for confirmation and then for target 1. */
export const WAIT = { levels: 60, wave3: 120 };
const MOST_FAILED = 0.1;

export type Call = { kind: "levels" | "wave3"; symbol: string; name: string; /** Rules version of a levels call, or the direction of a wave 3 call. */ group: string; date: string; price: number; up: boolean;
  /** The level that must be passed first. */ confirm: number; /** The level that ends the call. */ fail: number; /** Target 1. Wave 3 calls end at `confirm`. */ target: number | null };
export type Outcome = "hit" | "failed" | "never confirmed" | "expired" | "open" | "waiting";
export type Result = { outcome: Outcome; /** Day it was decided. */ on: string | null; /** Odds of a random walk from the same distances, from 0 to 1. */ chance: number | null };
export type Tally = { kind: Call["kind"]; group: string; n: number; hit: number; failed: number; neverConfirmed: number; expired: number; open: number; /** Average odds, in percent, over the decided calls. */ chance: number | null };
export type Decided = Pick<Call, "kind" | "symbol" | "name" | "group" | "date"> & { on: string; outcome: Outcome };
export type Score = { month: string; tallies: Tally[]; decided: Decided[]; /** Calls whose prices could not be read. */ unread: number };

const DONE: Outcome[] = ["hit", "failed", "never confirmed", "expired"];
/** Follows one call on daily bars. If one bar touches both levels, the call counts as failed. Later splits are undone with the price logged on the day. */
export function follow(c: Call, bars: Bar[]): Result | null {
  const at = bars.findIndex(b => b.d === c.date); if (at < 0 || !(c.price > 0)) return null;
  const k = bars[at].c / c.price, s = c.up ? 1 : -1, fail = c.fail * k, confirm = c.confirm * k;
  const race = (from: number, goal: number, wait: number, miss: Outcome): Result => {
    const risk = (bars[from].c - fail) * s, room = (goal - bars[from].c) * s, chance = risk > 0 && room > 0 ? risk / (risk + room) : null;
    for (let j = from + 1; j < bars.length && j <= from + wait; j++) {
      if (((c.up ? bars[j].l : bars[j].h) - fail) * s < 0) return { outcome: "failed", on: bars[j].d, chance };
      if (((c.up ? bars[j].h : bars[j].l) - goal) * s > 0) return { outcome: "hit", on: bars[j].d, chance };
    }
    return bars.length > from + wait ? { outcome: miss, on: bars[from + wait].d, chance: null } : { outcome: "open", on: null, chance: null };
  };
  if (c.kind === "wave3") return race(at, confirm, WAIT.wave3, "expired");
  // Levels: a close above confirmation comes first, and a close below support before it ends the call.
  for (let j = at; j < bars.length && j <= at + WAIT.levels; j++) {
    if (bars[j].c > confirm) return bars[j].c >= c.target! * k ? { outcome: "hit", on: bars[j].d, chance: null } : race(j, c.target! * k, WAIT.levels, "expired");
    if (j > at && bars[j].c < fail) return { outcome: "never confirmed", on: bars[j].d, chance: null };
  }
  return bars.length > at + WAIT.levels ? { outcome: "never confirmed", on: bars[at + WAIT.levels].d, chance: null } : { outcome: "waiting", on: null, chance: null };
}

/** Scores calls in date order. A stock has one running call of each kind at a time: the same view logged again the next day is not a new call. */
export function score(month: string, calls: Call[], prices: Map<string, Bar[]>): Score {
  const tallies = new Map<string, Tally & { odds: number[] }>(), busy = new Map<string, string | null>(), decided: Decided[] = []; let unread = 0;
  for (const c of [...calls].sort((a, b) => a.date.localeCompare(b.date))) {
    if (c.date.slice(0, 7) > month) continue;
    const key = `${c.kind}|${c.group}|${c.symbol}`, until = busy.get(key);
    if (until === null || (until !== undefined && c.date <= until)) continue;
    const bars = prices.get(c.symbol)?.filter(b => b.d.slice(0, 7) <= month), r = bars && follow(c, bars);
    if (!r) { unread++; continue; }
    busy.set(key, r.on);
    const id = `${c.kind}|${c.group}`; let t = tallies.get(id);
    if (!t) tallies.set(id, t = { kind: c.kind, group: c.group, n: 0, hit: 0, failed: 0, neverConfirmed: 0, expired: 0, open: 0, chance: null, odds: [] });
    t.n++; t[r.outcome === "never confirmed" ? "neverConfirmed" : r.outcome === "waiting" ? "open" : r.outcome]++;
    if (r.chance != null) t.odds.push(r.chance);
    if (DONE.includes(r.outcome) && r.on!.slice(0, 7) === month) decided.push({ kind: c.kind, symbol: c.symbol, name: c.name, group: c.group, date: c.date, on: r.on!, outcome: r.outcome });
  }
  return { month, unread, decided: decided.sort((a, b) => b.on.localeCompare(a.on) || a.symbol.localeCompare(b.symbol)),
    tallies: [...tallies.values()].map(({ odds, ...t }) => ({ ...t, chance: odds.length ? Math.round((100 * odds.reduce((a, b) => a + b, 0)) / odds.length) : null })) };
}

/** Wave 3 calls: every stock waiting for its wave 3 on a saved list, by the count its page shows first. */
export const fromList = (l: Wave3List): Call[] => l.rows.flatMap(r => r.setups.filter(s => s.method === "big" && s.days == null).map(s =>
  ({ kind: "wave3" as const, symbol: r.symbol, name: r.name, group: s.dir, date: r.bar, price: r.price, up: s.dir === "up", confirm: s.breakout, fail: s.stop, target: null })));

type Db = Pick<Client, "query">;
const SCHEMA = "create table if not exists scores (month text primary key, created_at timestamptz not null default now(), score jsonb not null)";
const has = async (db: Db, table: string) => (await db.query("select to_regclass($1) as t", [table])).rows[0]?.t != null;
export async function savedCalls(db: Db, month: string): Promise<Call[]> {
  const end = `${month}-31`, out: Call[] = [];
  if (await has(db, "calls")) for (const r of (await db.query("select symbol, name, rules_version, to_char(bar_date, 'YYYY-MM-DD') as d, price, trigger_level, support, target1 from calls where not provisional and to_char(bar_date, 'YYYY-MM-DD') <= $1", [end])).rows)
    out.push({ kind: "levels", symbol: r.symbol, name: r.name, group: String(r.rules_version), date: r.d, price: r.price, up: true, confirm: r.trigger_level, fail: r.support, target: r.target1 });
  if (await has(db, "wave3_scans")) for (const r of (await db.query("select list from wave3_scans where to_char(as_of, 'YYYY-MM-DD') <= $1", [end])).rows) out.push(...fromList(r.list));
  return out;
}
/** The month before the one it is now in India. */
export const lastMonth = (now: Date) => { const t = new Date(now.getTime() + 19800e3); return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1)).toISOString().slice(0, 7); };

export type Ran = { status: "saved" | "not saved" | "already saved" | "no calls" | "too many failures" | "running"; month: string; calls?: number; failed?: number };
/** Safe to call again: a month is scored once, and two runs never overlap. */
export async function runScore(db: Db, now = new Date(), load: (s: string) => Promise<{ bars: Bar[] }> = history, write = true): Promise<Ran> {
  const month = lastMonth(now);
  if (!(await db.query("select pg_try_advisory_lock(7203) as ok")).rows[0].ok) return { status: "running", month };
  if (write) await db.query(SCHEMA);
  if (await has(db, "scores") && (await db.query("select 1 from scores where month = $1", [month])).rows.length) return { status: "already saved", month };
  const calls = await savedCalls(db, month); if (!calls.length) return { status: "no calls", month };
  const symbols = [...new Set(calls.map(c => c.symbol))], prices = new Map<string, Bar[]>(); let todo = symbols;
  for (const n of [10, 4, 2]) {
    const queue = [...todo], failed: string[] = [];
    await Promise.all(Array.from({ length: n }, async () => { for (let s = queue.shift(); s; s = queue.shift()) try { prices.set(s, (await load(s)).bars); } catch { failed.push(s); } }));
    todo = failed; if (!todo.length) break;
  }
  const found = { month, calls: calls.length, failed: todo.length };
  if (todo.length > MOST_FAILED * symbols.length) return { status: "too many failures", ...found };
  const done = score(month, calls, prices); if (!write) return { status: "not saved", ...found };
  await db.query("insert into scores (month, score) values ($1, $2) on conflict do nothing", [month, JSON.stringify(done)]);
  return { status: "saved", ...found };
}

/** What the page shows: the saved months, newest first, and what is waiting for the first or next score. */
export type Scores = { scores: Score[]; next: string; waiting: { levels: number; wave3: number } | null };
export async function readScores(db: Db): Promise<Pick<Scores, "scores" | "waiting">> {
  const scores = await has(db, "scores") ? (await db.query("select score from scores order by month desc limit 12")).rows.map(r => r.score as Score) : [];
  const levels = await has(db, "calls") ? Number((await db.query("select count(distinct symbol) as n from calls where not provisional")).rows[0].n) : 0;
  const list = await has(db, "wave3_scans") ? (await db.query("select list from wave3_scans order by as_of desc limit 1")).rows[0]?.list as Wave3List | undefined : undefined;
  return { scores, waiting: { levels, wave3: list ? fromList(list).length : 0 } };
}
export async function open(): Promise<Client | null> {
  if (!process.env.DATABASE_URL) return null;
  const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10_000, query_timeout: 30_000 });
  db.on("error", e => console.error("Score connection error", e.message));
  await db.connect(); return db;
}
