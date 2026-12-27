import { NextRequest, NextResponse } from "next/server";
// Optional shared password for colleagues outside the Vercel team. Set APP_PASSWORD to turn it on.
export function middleware(req: NextRequest) {
  const want = process.env.APP_PASSWORD;
  if (!want) return NextResponse.next();
  const h = req.headers.get("authorization") ?? "";
  if (h.startsWith("Basic ")) {
    const pass = atob(h.slice(6)).split(":").slice(1).join(":");
    if (pass === want) return NextResponse.next();
  }
  return new NextResponse("Password required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="TA dashboard"' } });
}
// The daily scan is called by Vercel, which cannot send this password. It has its own check.
export const config = { matcher: "/((?!api/scan$).*)" };
