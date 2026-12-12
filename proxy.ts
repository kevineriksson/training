import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, isValidSessionToken } from "@/lib/auth";

/**
 * Password gate for the whole app. (Next 16 renamed `middleware` to `proxy`.)
 *
 * Disabled entirely unless AUTH_PASSWORD is set, so local development is unaffected — but on a
 * public deployment it's the only thing standing between a URL and a year of personal health
 * data.
 */
const PUBLIC_PATHS = ["/login", "/api/login", "/manifest.webmanifest", "/sw.js", "/icons"];

export async function proxy(request: NextRequest) {
  const password = process.env.AUTH_PASSWORD;
  if (!password) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (await isValidSessionToken(token, password)) return NextResponse.next();

  // API calls get a status they can act on; page loads get the login screen.
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Everything except Next's own static output, which has no data in it.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
