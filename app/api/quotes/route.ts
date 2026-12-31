import { NextRequest, NextResponse } from "next/server";
import { quote } from "@/lib/data";
import { isSymbol, MOST } from "@/lib/sector-list";
export const dynamic = "force-dynamic";
/** The latest price of each stock in a sector. One without a price is left out. */
export async function GET(req: NextRequest) {
  const symbols = [...new Set((req.nextUrl.searchParams.get("symbols") ?? "").split(","))].filter(isSymbol).slice(0, MOST.stocks);
  const found = await Promise.all(symbols.map(s => quote(s).catch(() => null)));
  return NextResponse.json(found.filter(x => x), { headers: { "Cache-Control": "private, no-store" } });
}
