import type { Client } from "pg";
import { isOwner, LEAST_KEY } from "./turns";
import { applyEdit, type Edit, type Sector } from "./sector-list";
// The owner's sectors, kept on the server. Everyone sees them, and only the owner can change them.
type Db = Pick<Client, "query">;
// Every change adds a row with the whole list, and the newest one counts, so a sector deleted by mistake can be found again.
const SCHEMA = "create table if not exists sector_lists (id bigint generated always as identity primary key, saved_at timestamptz not null default now(), sectors jsonb not null)";
export async function readSectors(db: Db): Promise<Sector[]> {
  if ((await db.query("select to_regclass('sector_lists') as t")).rows[0]?.t == null) return [];
  return (await db.query("select sectors from sector_lists order by id desc limit 1")).rows[0]?.sectors ?? [];
}
/** Applies one edit to the newest saved list, so two open windows cannot undo each other. Checks the key first, so a stranger cannot reach the database. */
export async function edit(body: any, connect: () => Promise<(Db & { end(): Promise<void> }) | null>, key: string | undefined): Promise<{ status: number; error?: string; sectors?: Sector[] }> {
  const who = isOwner(body?.key, key);
  if (who === "not set up") return { status: 503, error: `Saving is not set up yet. Add OWNER_KEY, with at least ${LEAST_KEY} characters, in the Vercel settings and redeploy.` };
  if (who === "no") return { status: 403, error: "That owner key is not right, so nothing was saved." };
  let db: Awaited<ReturnType<typeof connect>> = null;
  try {
    db = await connect(); if (!db) return { status: 503, error: "Saving works on the live page only." };
    await db.query(SCHEMA); await db.query("begin"); await db.query("lock table sector_lists in exclusive mode");
    const next = applyEdit(await readSectors(db), body.edit as Edit);
    if (typeof next === "string") { await db.query("rollback"); return { status: 400, error: next }; }
    await db.query("insert into sector_lists (sectors) values ($1)", [JSON.stringify(next)]); await db.query("commit");
    return { status: 200, sectors: next };
  } catch (e) {
    console.error("Sectors not saved", e instanceof Error ? e.message : e); return { status: 502, error: "The sectors could not be saved. Please try again." };
  } finally { await db?.end().catch(() => {}); } // Closing the connection also undoes a change that was not finished.
}
