import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { edit } from "@/lib/sectors";
import { isTrial, keptSectors, TAG } from "@/lib/sectors-kept";
import { openLive } from "@/lib/turns-kept";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET() {
  if (isTrial()) return NextResponse.json({ sectors: [], trial: true }, { headers });
  try { return NextResponse.json({ sectors: await keptSectors(), trial: false }, { headers }); }
  catch (e) { console.error("Sectors not read", e instanceof Error ? e.message : e); return NextResponse.json({ error: "The sectors could not be read." }, { status: 502, headers }); }
}
/** Makes one change to the sectors. Needs the owner's key. */
export async function POST(req: NextRequest) {
  const { status, ...answer } = await edit(await req.json().catch(() => null), openLive, process.env.OWNER_KEY);
  if (status === 200) revalidateTag(TAG);
  return NextResponse.json(answer, { status, headers });
}
