import { unstable_cache } from "next/cache";
import { open } from "./score";
import type { Sector } from "./sector-list";
import { readSectors } from "./sectors";
export const TAG = "sector-lists";
/** A preview has no database, so there the browser keeps its own trial copy. */
export const isTrial = () => !process.env.DATABASE_URL || (!!process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production");
// Shared by all server instances until the owner saves again, so page views do not keep waking the database.
export const keptSectors: () => Promise<Sector[]> = unstable_cache(async () => { const db = await open(); if (!db) throw new Error("No database"); try { return await readSectors(db); } finally { await db.end().catch(() => {}); } }, [TAG], { tags: [TAG], revalidate: 86400 });
