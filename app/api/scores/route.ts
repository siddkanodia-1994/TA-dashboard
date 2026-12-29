import { NextResponse } from "next/server";
import { lastMonth, open, readScores, type Scores } from "@/lib/score";
export const dynamic = "force-dynamic";
// Kept for 15 minutes in each server instance, so page views do not keep waking the database.
let kept: { at: number; data: Scores } | null = null;
export async function GET() {
  if (!kept || Date.now() - kept.at > 900e3) {
    let db: Awaited<ReturnType<typeof open>> = null;
    try {
      db = await open(); const found = db ? await readScores(db) : { scores: [], waiting: null };
      // The month that is scored next: last month until it is saved, then this one.
      const last = lastMonth(new Date()), now = new Date(Date.now() + 19800e3).toISOString().slice(0, 7);
      kept = { at: Date.now(), data: { ...found, next: found.scores[0]?.month === last || !found.scores.length && last < "2026-12" ? now : last } };
    } catch (e) {
      console.error("Scores not read", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "The scores could not be read" }, { status: 502 });
    } finally { await db?.end().catch(() => {}); }
  }
  return NextResponse.json(kept.data, { headers: { "Cache-Control": "private, max-age=900" } });
}
