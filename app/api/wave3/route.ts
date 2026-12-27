import { NextResponse } from "next/server";
import shipped from "@/lib/wave3.json";
import { savedList } from "@/lib/scan";
import type { Wave3List } from "@/lib/wave3";
export const dynamic = "force-dynamic";
// Kept for 15 minutes in each server instance, so page views do not keep waking the database.
let kept: { at: number; list: Wave3List } | null = null;
export async function GET() {
  if (!kept || Date.now() - kept.at > 900e3) {
    const saved = await savedList(), own = shipped as unknown as Wave3List;
    kept = { at: Date.now(), list: saved && saved.asOf >= own.asOf ? saved : own };
  }
  return NextResponse.json(kept.list, { headers: { "Cache-Control": "private, max-age=900" } });
}
