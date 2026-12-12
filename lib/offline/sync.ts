import { db, type MutationKind, type QueuedMutation } from "./db";

function requestFor(mutation: QueuedMutation): { url: string; method: string } {
  switch (mutation.kind) {
    case "session.upsert":
      return { url: "/api/sessions", method: "POST" };
    case "session.complete":
      return { url: `/api/sessions/${mutation.payload.id}`, method: "PATCH" };
    case "session.skip":
      return { url: `/api/sessions/${mutation.payload.id}`, method: "PATCH" };
    case "setlog.upsert":
      return { url: "/api/set-logs", method: "POST" };
  }
}

let flushing = false;

/** Walks the queue in order, oldest first. Stops at the first failure (network still down,
 * or a genuine server error) and leaves everything from that point queued for the next attempt
 * — never drops a mutation just because a later one might succeed out of order. */
export async function flushQueue(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const pending = await db.mutations.orderBy("createdAt").toArray();
    for (const mutation of pending) {
      const { url, method } = requestFor(mutation);
      try {
        const res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mutation.payload),
        });
        if (!res.ok) {
          console.error(`sync failed for ${mutation.kind} (${res.status}), will retry later`);
          break;
        }
        await db.mutations.delete(mutation.id);
      } catch {
        // offline or network error — stop here, retry on next flush
        break;
      }
    }
  } finally {
    flushing = false;
  }
}

let lastCreatedAt = 0;

export async function enqueue(kind: MutationKind, payload: Record<string, unknown>): Promise<void> {
  // Strictly increasing, so two mutations queued in the same millisecond keep the order they
  // were made in. A tie would fall back to sorting by random id, and a "complete session"
  // replayed before the "create session" it depends on fails and blocks the queue behind it.
  lastCreatedAt = Math.max(Date.now(), lastCreatedAt + 1);
  await db.mutations.add({
    id: crypto.randomUUID(),
    kind,
    payload,
    createdAt: lastCreatedAt,
  });
  void flushQueue();
}

/** Tries to drain the queue now, waiting up to `timeoutMs`. Resolves true once everything has
 * reached the server, false if it's still queued (offline) — the queue keeps retrying either
 * way. Used before navigating to a server-rendered page that should reflect the change. */
export async function syncNow(timeoutMs = 5_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    await flushQueue();
    if ((await db.mutations.count()) === 0) return true;
    if (Date.now() >= deadline) return false;
    // A flush already in flight returns immediately without our newest mutation; give it a beat.
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

export function setupAutoFlush(): () => void {
  const onOnline = () => void flushQueue();
  window.addEventListener("online", onOnline);
  void flushQueue();
  const interval = setInterval(() => void flushQueue(), 15_000);
  return () => {
    window.removeEventListener("online", onOnline);
    clearInterval(interval);
  };
}
