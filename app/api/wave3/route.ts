import { NextResponse } from "next/server";
import shipped from "@/lib/wave3.json";
import { nifty } from "@/lib/data";
import { missing, savedList } from "@/lib/scan";
import type { Wave3List } from "@/lib/wave3";
export const dynamic = "force-dynamic";
// Kept for 15 minutes in each server instance, so page views do not keep waking the database.
let kept: { at: number; list: Wave3List } | null = null;
export async function GET() {
  if (!kept || Date.now() - kept.at > 900e3) {
    const [saved, index] = await Promise.all([savedList(), nifty()]), own = shipped as unknown as Wave3List;
    const list = saved && saved.asOf >= own.asOf ? saved : own;
    kept = { at: Date.now(), list: { ...list, missing: missing(list.asOf, index ?? [], Date.now()) } };
  }
  return NextResponse.json(kept.list, { headers: { "Cache-Control": "private, max-age=900" } });
}
