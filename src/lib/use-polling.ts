"use client";

import { useEffect, useRef } from "react";

/*
 * usePolling — pengganti Supabase Realtime (postgres_changes).
 * Neon tidak punya realtime; polling wajar 20 detik + saat tab
 * kembali terlihat. Callback harus silent-refresh (tanpa spinner).
 */
export function usePolling(callback: () => void, intervalMs = 20_000): void {
  const ref = useRef(callback);
  ref.current = callback;
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") ref.current();
    };
    const id = setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [intervalMs]);
}
