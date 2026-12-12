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

export async function enqueue(kind: MutationKind, payload: Record<string, unknown>): Promise<void> {
  await db.mutations.add({
    id: crypto.randomUUID(),
    kind,
    payload,
    createdAt: Date.now(),
  });
  void flushQueue();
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
