import { createHash, timingSafeEqual } from "node:crypto";
import type { Client } from "pg";
import { checkTurns, FIXED, type Turns } from "./turn-sizes";
// The reversal that counts as a turn for the bands. Everyone sees the saved numbers, and only the owner can change them.
type Db = Pick<Client, "query">;
// Every change adds a row, and the newest one counts.
const SCHEMA = "create table if not exists turn_sizes (id bigint generated always as identity primary key, saved_at timestamptz not null default now(), daily float8 not null, weekly float8 not null)";
// Added on 30 Dec 2026. Rows from before have none, and until the next save the table itself has no such column.
const MONTHLY = "alter table turn_sizes add column if not exists monthly float8";
/** A shorter key could be guessed, so it is refused. The key itself is only in the OWNER_KEY setting on Vercel, because this code is public. */
export const LEAST_KEY = 12;
const hash = (s: string) => createHash("sha256").update(s).digest();
export function isOwner(given: unknown, want: string | undefined): "yes" | "no" | "not set up" {
  if (!want || want.length < LEAST_KEY) return "not set up";
  return typeof given === "string" && timingSafeEqual(hash(given), hash(want)) ? "yes" : "no";
}
export async function readTurns(db: Db): Promise<Turns> {
  if ((await db.query("select to_regclass('turn_sizes') as t")).rows[0]?.t == null) return FIXED;
  const r = (await db.query("select * from turn_sizes order by id desc limit 1")).rows[0];
  return r ? { daily: r.daily, weekly: r.weekly, monthly: r.monthly ?? FIXED.monthly } : FIXED;
}
export async function saveTurns(db: Db, t: Turns): Promise<void> {
  await db.query(SCHEMA); await db.query(MONTHLY); await db.query("insert into turn_sizes (daily, weekly, monthly) values ($1, $2, $3)", [t.daily, t.weekly, t.monthly]);
}
/** Checks the key before anything else, so a stranger learns nothing and cannot reach the database. */
export async function change(body: any, connect: () => Promise<(Db & { end(): Promise<void> }) | null>, key: string | undefined): Promise<{ status: number; error?: string; turns?: Turns }> {
  const who = isOwner(body?.key, key);
  if (who === "not set up") return { status: 503, error: `Saving is not set up yet. Add OWNER_KEY, with at least ${LEAST_KEY} characters, in the Vercel settings and redeploy.` };
  if (who === "no") return { status: 403, error: "That owner key is not right, so nothing was saved." };
  const turns = checkTurns(body); if (typeof turns === "string") return { status: 400, error: turns };
  let db: Awaited<ReturnType<typeof connect>> = null;
  try {
    db = await connect(); if (!db) return { status: 503, error: "Saving works on the live page only." };
    await saveTurns(db, turns); return { status: 200, turns };
  } catch (e) {
    console.error("Turn sizes not saved", e instanceof Error ? e.message : e); return { status: 502, error: "The numbers could not be saved. Please try again." };
  } finally { await db?.end().catch(() => {}); }
}
