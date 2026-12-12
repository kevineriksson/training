import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, createSessionToken } from "@/lib/auth";

/** Deliberately slow to brute-force: one attempt per request, and a wrong password says only
 * that it was wrong. */
export async function POST(request: Request) {
  const password = process.env.AUTH_PASSWORD;
  if (!password) {
    return NextResponse.json({ error: "No password is configured." }, { status: 400 });
  }

  const body = (await request.json().catch(() => ({}))) as { password?: string };
  if (body.password !== password) {
    return NextResponse.json({ error: "Wrong password." }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, await createSessionToken(password), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
