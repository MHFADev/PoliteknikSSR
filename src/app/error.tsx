"use client";

import { useEffect, useState } from "react";

/*
 * Batas error global: halaman tidak boleh blank putih permanen.
 * Bila penyebabnya sesi dicabut (paksa logout/kedaluwarsa), langsung
 * ke login lewat rute pembersih cookie; selain itu tampilkan pesan
 * + tombol muat ulang / ke login.
 */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json().catch(() => null))
      .then((data) => {
        if (!alive) return;
        if (data && !data.user && window.location.pathname !== "/login") {
          window.location.replace("/api/auth/session-ended");
          return;
        }
        setChecking(false);
      })
      .catch(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, []);

  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">
          {checking ? "Memeriksa sesi…" : "Halaman bermasalah"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          {checking
            ? "Sebentar, kami cek dulu sesi kamu masih aktif atau sudah berakhir."
            : "Terjadi gangguan saat memuat halaman ini. Muat ulang, atau masuk lagi bila sesi kamu sudah berakhir."}
        </p>
        {!checking && (
          <div className="mt-5 flex gap-2">
            <button
              onClick={() => reset()}
              className="min-h-11 flex-1 rounded-xl bg-[#2563eb] px-4 text-sm font-semibold text-white"
            >
              Muat ulang
            </button>
            <a
              href="/api/auth/session-ended"
              className="flex min-h-11 flex-1 items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700"
            >
              Ke halaman masuk
            </a>
          </div>
        )}
      </div>
    </main>
  );
}
