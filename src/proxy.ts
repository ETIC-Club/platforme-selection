import { NextRequest, NextResponse } from "next/server";
import { getActor, requireEventAccess } from "./lib/auth";

export async function proxy(request: NextRequest) {
  try {
    const actor = await getActor(request);
    const path = request.nextUrl.pathname;
    const adminOnly =
      /^\/(users|logs|history|selectors|admin|dev)(\/|$)/.test(path) ||
      /\/candidatures\/(to-review|decisions)$/.test(path) ||
      /\/selectors(\/|$)/.test(path);
    if (adminOnly && !actor.isSuperAdmin)
      return NextResponse.redirect(new URL("/events", request.url));
    const event = path.match(/^\/events\/([^/]+)(?:\/|$)/);
    if (event) {
      try {
        requireEventAccess(actor, Number(event[1]));
      } catch {
        return NextResponse.redirect(new URL("/events", request.url));
      }
    }
    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL("/login", request.url));
  }
}
export const config = {
  matcher: [
    "/",
    "/events/:path*",
    "/my-evaluations",
    "/users/:path*",
    "/logs/:path*",
    "/history/:path*",
    "/selectors/:path*",
    "/admin/:path*",
    "/dev/:path*",
  ],
};
