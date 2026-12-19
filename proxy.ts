import { NextResponse, type NextRequest } from "next/server";

// NOTE: Next.js 16 Node.js proxy middleware with @supabase/ssr is marked
// experimental on Cloudflare Workers by OpenNext and causes Error 1101 on
// static routes like /login. Auth is enforced by Supabase RLS and API routes.
export async function proxy(_request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
