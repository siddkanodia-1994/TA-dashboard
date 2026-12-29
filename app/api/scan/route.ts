import { NextRequest, NextResponse } from "next/server";
import { runDaily } from "@/lib/scan";
export const dynamic = "force-dynamic";
export const maxDuration = 800;
// Called by the schedule in vercel.json at 17:00 IST on weekdays, and again at 19:00, which does nothing if the day is already saved. Set CRON_SECRET in Vercel to refuse everyone else.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const start = Date.now();
  try {
    const done = await runDaily(), seconds = Math.round((Date.now() - start) / 1000);
    (done.status === "too many failures" ? console.error : console.log)("Wave 3 scan", JSON.stringify({ ...done, seconds }));
    return NextResponse.json({ ...done, seconds }, { status: done.status === "too many failures" ? 502 : 200 });
  } catch (e) {
    console.error("Wave 3 scan failed", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "The scan failed" }, { status: 500 });
  }
}
