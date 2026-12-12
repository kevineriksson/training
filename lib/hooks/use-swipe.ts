"use client";

import { useRef } from "react";

const SWIPE_THRESHOLD_PX = 50;

export function useSwipe(onSwipeLeft: () => void, onSwipeRight: () => void) {
  const startX = useRef<number | null>(null);

  return {
    onTouchStart: (e: React.TouchEvent) => {
      startX.current = e.touches[0].clientX;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (startX.current === null) return;
      const deltaX = e.changedTouches[0].clientX - startX.current;
      if (Math.abs(deltaX) > SWIPE_THRESHOLD_PX) {
        if (deltaX < 0) onSwipeLeft();
        else onSwipeRight();
      }
      startX.current = null;
    },
  };
}
