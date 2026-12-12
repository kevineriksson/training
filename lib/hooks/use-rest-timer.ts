"use client";

import { useEffect, useRef, useState } from "react";

/** Rest timer that survives a screen lock or backgrounded tab: the target end-timestamp is
 * persisted, and remaining time is always recomputed from the wall clock rather than trusting
 * an interval to have ticked every second while hidden. */
export function useRestTimer(storageKey: string) {
  const [endsAt, setEndsAt] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const saved = window.localStorage.getItem(storageKey);
    return saved ? Number(saved) : null;
  });
  const [remaining, setRemaining] = useState(0);
  const firedRef = useRef(false);

  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      void Notification.requestPermission();
    }
  }, []);

  useEffect(() => {
    if (!endsAt) return;
    firedRef.current = false;

    function tick() {
      const rem = Math.max(0, Math.round(((endsAt as number) - Date.now()) / 1000));
      setRemaining(rem);
      if (rem <= 0 && !firedRef.current) {
        firedRef.current = true;
        navigator.vibrate?.([200, 100, 200]);
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("Rest over", { body: "Time for your next set." });
        }
        window.localStorage.removeItem(storageKey);
      }
    }

    tick();
    const interval = setInterval(tick, 1000);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [endsAt, storageKey]);

  function start(seconds: number) {
    const target = Date.now() + seconds * 1000;
    window.localStorage.setItem(storageKey, String(target));
    setEndsAt(target);
  }

  function clear() {
    window.localStorage.removeItem(storageKey);
    setEndsAt(null);
    setRemaining(0);
  }

  return { remaining, start, clear, isActive: endsAt !== null && remaining > 0 };
}
