import { NextRequest, NextResponse } from "next/server";
// Optional shared password for colleagues outside the Vercel team. Set APP_PASSWORD to turn it on.
export function middleware(req: NextRequest) {
  const want = process.env.APP_PASSWORD;
  if (!want) return NextResponse.next();
  const h = req.headers.get("authorization") ?? "";
  if (h.startsWith("Basic ")) {
    let pass: string | null = null; try { pass = atob(h.slice(6)).split(":").slice(1).join(":"); } catch { /* not a valid header, so ask again */ }
    if (pass === want) return NextResponse.next();
  }
  return new NextResponse("Password required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="TA dashboard"' } });
}
// The daily scan and the monthly score are called by Vercel, which cannot send this password. They have their own check.
export const config = { matcher: "/((?!api/(?:scan|score)$).*)" };
