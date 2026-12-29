import { NextRequest, NextResponse } from "next/server";
import { open, runScore } from "@/lib/score";
export const dynamic = "force-dynamic";
export const maxDuration = 800;
// Called by the schedule in vercel.json at 20:00 IST on the first three days of a month: the later runs do nothing once the month is saved. Only production has a schedule and saves.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  if (process.env.VERCEL_ENV !== "production") return NextResponse.json({ error: "Scores are saved in production only" }, { status: 400 });
  let db: Awaited<ReturnType<typeof open>> = null;
  try {
    db = await open(); if (!db) throw new Error("DATABASE_URL is not set");
    const done = await runScore(db), bad = done.status === "too many failures";
    (bad ? console.error : console.log)("Monthly score", JSON.stringify(done));
    return NextResponse.json(done, { status: bad ? 502 : 200 });
  } catch (e) {
    console.error("Monthly score failed", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "The score failed" }, { status: 500 });
  } finally { await db?.end().catch(() => {}); } // closing the connection releases the lock
}
