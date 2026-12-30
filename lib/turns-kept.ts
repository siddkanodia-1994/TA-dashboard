import { unstable_cache } from "next/cache";
import { open } from "./score";
import { FIXED, type Turns } from "./turn-sizes";
import { readTurns } from "./turns";
export const TAG = "turn-sizes";
/** Previews must not change the real settings. */
export const openLive = async () => (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production" ? null : open());
// Shared by all server instances until the owner saves again, so page views do not keep waking the database.
const kept = unstable_cache(async () => { const db = await open(); try { return db ? await readTurns(db) : FIXED; } finally { await db?.end().catch(() => {}); } }, [TAG], { tags: [TAG], revalidate: 86400 });
/** A copy kept from before the monthly size gets the standard one. Never throws: if the saved numbers cannot be read, the standard ones are used and the page says so. */
export async function savedTurns(): Promise<Turns & { failed: boolean }> {
  if (!process.env.DATABASE_URL) return { ...FIXED, failed: false };
  try { return { ...FIXED, ...(await kept()), failed: false }; } catch (e) { console.error("Turn sizes not read", e instanceof Error ? e.message : e); return { ...FIXED, failed: true }; }
}
