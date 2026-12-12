"use client";

import { useEffect } from "react";

/** Keeps the screen awake while `active` is true. Browsers release the lock whenever the tab
 * is hidden, so it must be re-acquired on visibilitychange rather than requested once. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;

    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    async function acquire() {
      try {
        sentinel = await navigator.wakeLock.request("screen");
      } catch {
        // wake lock can be refused (low battery, unsupported) — logging still works without it
      }
    }

    async function handleVisibility() {
      if (document.visibilityState === "visible" && !cancelled) {
        await acquire();
      }
    }

    void acquire();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      void sentinel?.release();
    };
  }, [active]);
}
