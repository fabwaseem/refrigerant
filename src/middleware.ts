import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Route protection.
 *
 * This is an **optimistic** check: it only asks whether a session cookie is present, so
 * an unauthenticated visitor is redirected without a database round trip on every
 * request. It is not the access control — every server action and route handler still
 * calls `requirePermission`, because a cookie proves nothing about what its holder may
 * do (plan §18).
 */
export function middleware(request: NextRequest) {
  const session = getSessionCookie(request);
  const { pathname, search } = request.nextUrl;

  if (!session) {
    const url = new URL("/sign-in", request.url);
    // Preserve where they were heading so sign-in can return them there.
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
