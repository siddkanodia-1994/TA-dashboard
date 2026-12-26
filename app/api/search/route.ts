import { NextRequest, NextResponse } from "next/server";
import { search } from "@/lib/data";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 40);
  if (q.length < 2) return NextResponse.json([]);
  try { return NextResponse.json(await search(q)); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Search failed" }, { status: 502 }); }
}
