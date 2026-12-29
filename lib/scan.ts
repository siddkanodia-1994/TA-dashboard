import { Client } from "pg";
import { history } from "./data";
import { sessionOpen } from "./panel";
import { collect, read, type Company, type Read, type Wave3List } from "./wave3";
import universe from "./universe.json";
// The daily wave 3 scan: reads every company in universe.json after the close and saves one list per day. Rows are never updated or deleted.
export const COMPANIES: Company[] = (universe.companies as [string, string, number, string][]).map(([symbol, name, cap, on]) => ({ symbol, name, cap, on }));
/** Above this share of failed price requests, the list would be misleading and is not saved. */
const MOST_FAILED = 0.1;
const SCHEMA = "create table if not exists wave3_scans (as_of date primary key, created_at timestamptz not null default now(), list jsonb not null)";
type Db = Pick<Client, "query">;

export async function scanAll(companies = COMPANIES, load = history, workers = 10): Promise<{ list: Wave3List; failed: number }> {
  const reads: Read[] = []; let todo = companies, failed: Company[] = [];
  // The second and third rounds retry what failed, more gently.
  for (const n of [workers, 4, 2]) {
    const queue = [...todo]; failed = [];
    await Promise.all(Array.from({ length: n }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        try {
          const h = await load(c.symbol), r = read(c, h.bars, h.adjustments, h.older);
          if (r) reads.push(r);
        } catch { failed.push(c); }
      }
    }));
    if (!failed.length) break;
    todo = failed;
  }
  return { list: collect(reads), failed: failed.length };
}

export const latest = async (db: Db): Promise<Wave3List | null> => (await db.query("select list from wave3_scans order by as_of desc limit 1")).rows[0]?.list ?? null;

async function connect(): Promise<Client | null> {
  if (!process.env.DATABASE_URL) return null;
  const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10_000, query_timeout: 20_000 });
  db.on("error", e => console.error("Wave 3 scan connection error", e.message));
  await db.connect();
  return db;
}
/** Null when there is no database, no saved list yet, or a database problem: the page then shows the list shipped with the code. */
export async function savedList(): Promise<Wave3List | null> {
  let db: Client | null = null;
  try { db = await connect(); return db && await latest(db); }
  catch (e) { console.error("Saved wave 3 list not read", e instanceof Error ? e.message : e); return null; }
  finally { await db?.end().catch(() => {}); }
}

/** The last trading day whose list is missing, or null when the saved list is up to date. A day counts from 20:30 IST, after both scans. */
export function missing(asOf: string, closes: { d: string }[], now: number): string | null {
  const due = closes.filter(x => now >= Date.parse(`${x.d}T20:30:00+05:30`)).at(-1)?.d;
  return due && due > asOf ? due : null;
}

export type Outcome = { status: "saved" | "not saved" | "already saved" | "market open" | "too many failures" | "running"; asOf?: string; scanned?: number; listed?: number; failed?: number };
/** Safe to call again: a day is scanned only once, and two scans never run together. */
export async function daily(db: Db | null, now = new Date(), load = history, companies = COMPANIES): Promise<Outcome> {
  if (db) {
    if (!(await db.query("select pg_try_advisory_lock(7202) as ok")).rows[0].ok) return { status: "running" };
    await db.query(SCHEMA);
  }
  const probe = await load("RELIANCE.NS"), day = probe.bars[probe.bars.length - 1].d;
  if (sessionOpen(day, probe.asOf, now.getTime()) || now.getTime() < Date.parse(`${day}T16:00:00+05:30`)) return { status: "market open", asOf: day };
  if (db && (await db.query("select 1 from wave3_scans where as_of = $1", [day])).rows.length) return { status: "already saved", asOf: day };
  const { list, failed } = await scanAll(companies, load), found = { asOf: list.asOf, scanned: list.scanned, listed: list.rows.length, failed };
  // Prices for the day are not out for most stocks yet, or the feed is refusing requests.
  if (failed > MOST_FAILED * companies.length || list.asOf !== day) return { status: "too many failures", ...found };
  if (!db) return { status: "not saved", ...found };
  await db.query("insert into wave3_scans (as_of, list) values ($1, $2) on conflict do nothing", [list.asOf, JSON.stringify(list)]);
  return { status: "saved", ...found };
}
/** Only production saves. A preview runs the same scan and reports what it found. */
export async function runDaily(): Promise<Outcome> {
  const production = process.env.VERCEL_ENV === "production", db = production ? await connect() : null;
  if (production && !db) throw new Error("DATABASE_URL is not set");
  try { return await daily(db); } finally { await db?.end().catch(() => {}); } // closing the connection releases the lock
}
