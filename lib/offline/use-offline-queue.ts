"use client";

import { useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { setupAutoFlush, enqueue } from "./sync";

export function useOfflineQueue() {
  const pendingCount = useLiveQuery(() => db.mutations.count(), [], 0);

  useEffect(() => setupAutoFlush(), []);

  return { pendingCount: pendingCount ?? 0, enqueue };
}
