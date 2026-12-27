import { after, NextRequest, NextResponse } from "next/server";
import { history, nifty } from "@/lib/data";
import { analyze } from "@/lib/analyze";
import { logCall } from "@/lib/calls";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get("symbol") ?? "").toUpperCase();
  try {
    const [h, index] = await Promise.all([history(symbol), nifty()]);
    const a = analyze(h, index);
    after(() => logCall(a));
    return NextResponse.json(a, { headers: { "Cache-Control": "private, max-age=900" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Analysis failed" }, { status: 502 });
  }
}
