"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import { signOutAction } from "@/actions/auth";
import { motion, AnimatePresence } from "framer-motion";
import {
  CircleSlash as Ban,
  X,
} from "@coolicons/react";

/*
 * Penjaga sesi semua halaman terlindungi (dipasang sekali di root
 * layout). Dulu watcher hanya ada di 3 layout dashboard dan hanya
 * polling 15 detik: korban paksa logout di /absen, /complete-profile,
 * /waiting-approval, tab latar/PWA (interval dibekukan browser), atau
 * yang klik menu (halaman cache) diam di halaman terakhir selamanya,
 * tidak pernah balik login. Kini cek juga saat pindah halaman, tab
 * kembali aktif (visibility/focus/pageshow), dan jaringan online.
 */
const PROTECTED_PREFIXES = ["/dashboard", "/absen", "/complete-profile", "/waiting-approval"];
const POLL_MS = 5000;
function isProtected(pathname: string | null): boolean {
  if (!pathname) return false;
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

export function BlockedWatcher() {
  const router = useRouter();
  const pathname = usePathname();
  const [showPopup, setShowPopup] = useState(false);
  const blockedRef = useRef(false);
  const leavingRef = useRef(false);
  const inFlightRef = useRef(false);

  const handleBlocked = useCallback(() => {
    if (blockedRef.current) return;
    blockedRef.current = true;
    setShowPopup(true);
  }, []);

  const checkApproved = useCallback(async () => {
    if (leavingRef.current || inFlightRef.current) return;
    if (!isProtected(window.location.pathname)) return;
    inFlightRef.current = true;
    try {
      const res = await fetch("/api/me", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.ok && data && !data.user) {
        leavingRef.current = true;
        window.location.replace("/api/auth/session-ended");
        return;
      }
      if (data?.user && (data.user.blocked || data.user.approved === false)) {
        handleBlocked();
      }
    } catch { /* jaringan putus: coba lagi cek berikut */ }
    finally { inFlightRef.current = false; }
  }, [handleBlocked]);

  // Klik menu sesudah sesi dicabut: cek segera, jangan sajikan cache.
  useEffect(() => { checkApproved(); }, [pathname, checkApproved]);

  useEffect(() => {
    const intervalId = setInterval(checkApproved, POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") checkApproved(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", checkApproved);
    window.addEventListener("pageshow", checkApproved);
    window.addEventListener("online", checkApproved);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", checkApproved);
      window.removeEventListener("pageshow", checkApproved);
      window.removeEventListener("online", checkApproved);
    };
  }, [checkApproved]);

  async function handleLogout() {
    await signOutAction();
    setShowPopup(false);
    router.replace("/login?blocked=true");
    router.refresh();
  }

  return (
    <AnimatePresence>
      {showPopup && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm px-4"
        >
          <motion.div
            initial={{ scale: 0.9, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.9, y: 20 }}
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto w-14 h-14 rounded-full bg-red-100 flex items-center justify-center mb-4">
              <Ban className="w-7 h-7 text-red-500" />
            </div>
            <h2 className="text-lg font-bold text-gray-900 mb-2">
              Akun Anda Telah Diblokir
            </h2>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              Akun Anda telah diblokir oleh admin. Anda akan dialihkan ke halaman login.
            </p>
            <button
              onClick={handleLogout}
              className="w-full py-2.5 px-4 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 transition-colors"
            >
              <X className="w-4 h-4 inline-block mr-1.5 align-middle" />
              Keluar
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
