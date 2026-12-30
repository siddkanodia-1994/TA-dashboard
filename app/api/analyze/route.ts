import { after, NextRequest, NextResponse } from "next/server";
import { history, nifty } from "@/lib/data";
import { analyze } from "@/lib/analyze";
import { logCall } from "@/lib/calls";
import { readLook } from "@/lib/look-back";
import { savedTurns } from "@/lib/turns-kept";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get("symbol") ?? "").toUpperCase();
  try {
    const [h, index, turns] = await Promise.all([history(symbol), nifty(), savedTurns()]);
    const a = analyze(h, index, Date.now(), turns, readLook(req.nextUrl.searchParams.get("look")));
    after(() => logCall(a));
    return NextResponse.json(a, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Analysis failed" }, { status: 502 });
  }
}
