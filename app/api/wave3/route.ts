import { NextResponse } from "next/server";
import list from "@/lib/wave3.json";
// The saved list from research/wave3.ts. A daily scan replaces it once the owner has approved the scheduled job.
export function GET() { return NextResponse.json(list, { headers: { "Cache-Control": "private, max-age=900" } }); }
