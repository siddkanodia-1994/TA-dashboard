import { NextRequest, NextResponse } from "next/server";
import { history, nifty } from "@/lib/data";
import { analyze } from "@/lib/analyze";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get("symbol") ?? "").toUpperCase();
  try {
    const [h, index] = await Promise.all([history(symbol), nifty()]);
    return NextResponse.json(analyze(h, index), { headers: { "Cache-Control": "private, max-age=900" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Analysis failed" }, { status: 502 });
  }
}
