// components/StaleTabGuard.tsx
'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

const INACTIVITY_MS = 10 * 60 * 1000; // 10 minutes
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const;

export function StaleTabGuard() {
  const router = useRouter();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let lastActive = Date.now();

    const refresh = () => {
      lastActive = Date.now();
      router.refresh(); // clears the client-side route cache
    };

    const resetTimer = () => {
      lastActive = Date.now();
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        // Only refresh now if the tab is visible; otherwise the
        // visibilitychange handler will refresh on return.
        if (document.visibilityState === 'visible') refresh();
      }, INACTIVITY_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // Quick tab switches keep the current page; only refresh after real inactivity.
        // Compare timestamps because timers can be paused while hidden or asleep.
        if (Date.now() - lastActive >= INACTIVITY_MS) refresh();
        resetTimer();
      }
    };

    ACTIVITY_EVENTS.forEach((e) =>
      window.addEventListener(e, resetTimer, { passive: true })
    );
    document.addEventListener('visibilitychange', handleVisibilityChange);
    resetTimer();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, resetTimer));
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [router]);

  return null;
}