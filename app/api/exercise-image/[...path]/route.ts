import { NextResponse } from "next/server";

const UPSTREAM_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

/**
 * Serves an exercise demo photo through our own origin.
 *
 * The browser never talks to the upstream repository: the page requests this route, and the
 * bytes are fetched server-side and streamed back. That keeps the images same-origin (so the
 * service worker can cache them for offline gym use) without hotlinking from the client.
 *
 * Nothing is written to disk — serverless filesystems are read-only and per-invocation. The
 * long cache header does the work instead: the CDN and the service worker each keep a copy, so
 * upstream is hit once per image per edge, not once per page view.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;

  // These segments are interpolated into an upstream URL — anything but a plain
  // "Exercise_Name/0.jpg" is rejected rather than sanitised.
  if (segments.length === 0 || segments.some((s) => s.includes("..") || s.includes("/") || s.includes("\\"))) {
    return NextResponse.json({ error: "Invalid image path." }, { status: 400 });
  }

  const relativePath = segments.join("/");
  if (!/^[\w.\-]+\/\d+\.jpg$/i.test(relativePath)) {
    return NextResponse.json({ error: "Invalid image path." }, { status: 400 });
  }

  const upstream = await fetch(UPSTREAM_BASE + relativePath, {
    // Public-domain stills that never change, so let the platform cache them indefinitely.
    cache: "force-cache",
  });
  if (!upstream.ok) {
    return NextResponse.json({ error: "Image not found upstream." }, { status: 404 });
  }

  return new NextResponse(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
