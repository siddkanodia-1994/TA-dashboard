import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { change } from "@/lib/turns";
import { openLive, TAG } from "@/lib/turns-kept";
export const dynamic = "force-dynamic";
/** Saves the turn sizes of the Patterns view. Needs the owner's key. */
export async function POST(req: NextRequest) {
  const { status, ...answer } = await change(await req.json().catch(() => null), openLive, process.env.OWNER_KEY);
  if (status === 200) revalidateTag(TAG);
  return NextResponse.json(answer, { status, headers: { "Cache-Control": "no-store" } });
}
