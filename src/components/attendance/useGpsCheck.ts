"use client";

/*
 * useGpsCheck — status GPS REALTIME untuk presensi.
 * Aturan anti-basi (laporan Hilmi: pulang ke rumah lokasi masih
 * kebaca di SSR):
 * - watchPosition maximumAge 0 + akurasi tinggi, fix baru tiap mount,
 *   tiap halaman kembali terlihat (pageshow/focus/visibility), dan
 *   tiap tombol Perbarui Lokasi. State lama dibersihkan saat mulai.
 * - Fix dengan timestamp >30 detik ditolak, tidak pernah ditampilkan
 *   sebagai posisi sekarang; status inside kedaluwarsa sendiri
 *   sesudah 30 detik tanpa fix segar.
 * - Verifikasi server antre: posisi terbaru tidak dibuang throttle,
 *   hasil verifikasi lama tidak menimpa posisi yang lebih baru.
 * - Koordinat tidak disimpan di localStorage/cookie/state persisten.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { verifyAttendanceLocation } from "@/actions/location";

export const GPS_FRESH_MS = 30_000;

export type GpsStatus =
  | "idle"
  | "locating"
  | "inside"
  | "outside"
  | "accuracy"
  | "denied"
  | "unavailable"
  | "timeout"
  | "stale"
  | "no-location"
  | "error";

export interface GpsState {
  status: GpsStatus;
  message: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  distanceMeters?: number;
  radiusMeters?: number;
  locationName?: string;
  /** Timestamp fix GPS (pos.timestamp), bukan waktu render. */
  fixTimestamp?: number;
}

const INITIAL: GpsState = {
  status: "idle",
  message:
    "Presensi wajib memakai GPS realtime. Ketuk tombol di bawah, izinkan akses lokasi, dan pastikan kamu berada di titik lokasi PKL.",
};

interface PendingFix {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export function useGpsCheck(autoStart = true) {
  const [state, setState] = useState<GpsState>(INITIAL);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const watchId = useRef<number | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const verifying = useRef(false);
  const pending = useRef<PendingFix | null>(null);
  const lastVerifiedFix = useRef(0);
  const generation = useRef(0);

  const stop = useCallback(() => {
    generation.current += 1;
    pending.current = null;
    if (refreshTimer.current) {
      clearInterval(refreshTimer.current);
      refreshTimer.current = null;
    }
    if (watchId.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation?.clearWatch(watchId.current);
      watchId.current = null;
    }
  }, []);

  const verify = useCallback(async (fix: PendingFix, gen: number) => {
    verifying.current = true;
    try {
      const result = await verifyAttendanceLocation(
        fix.latitude,
        fix.longitude,
        fix.accuracy,
        fix.timestamp
      );
      // Hasil untuk fix lama tidak boleh menimpa posisi lebih baru,
      // dan watch yang sudah diganti (refresh/akun ganti) diabaikan.
      if (gen !== generation.current || fix.timestamp < lastVerifiedFix.current)
        return;
      lastVerifiedFix.current = fix.timestamp;
      setState({
        status: result.allowed
          ? "inside"
          : result.reason === "accuracy"
            ? "accuracy"
            : result.reason === "no-location"
              ? "no-location"
              : result.reason === "stale"
                ? "stale"
                : "outside",
        message: result.message,
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracyMeters: result.accuracyMeters ?? Math.round(fix.accuracy),
        distanceMeters: result.distanceMeters,
        radiusMeters: result.radiusMeters,
        locationName: result.locationName,
        fixTimestamp: fix.timestamp,
      });
    } catch {
      if (gen !== generation.current) return;
      setState({
        status: "error",
        message:
          "Gagal memverifikasi lokasi ke server. Periksa koneksi lalu ketuk Perbarui Lokasi.",
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracyMeters: Math.round(fix.accuracy),
        fixTimestamp: fix.timestamp,
      });
    } finally {
      verifying.current = false;
      const next = pending.current;
      pending.current = null;
      if (next && gen === generation.current) void verify(next, gen);
    }
  }, []);

  const start = useCallback(() => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setState({
        status: "unavailable",
        message:
          "Browser ini tidak mendukung GPS. Pakai Chrome/Safari terbaru lewat HTTPS.",
      });
      return;
    }
    if (!window.isSecureContext) {
      setState({
        status: "unavailable",
        message:
          "GPS hanya bisa diakses lewat HTTPS. Buka web PKL dari alamat resminya.",
      });
      return;
    }
    stop();
    const gen = generation.current;
    lastVerifiedFix.current = 0;
    // Bersihkan total: posisi/jarak/status lama tidak ditampilkan lagi
    // selagi mencari fix baru. Ini inti bug "masih kebaca di SSR".
    setState({
      status: "locating",
      message: "Mencari lokasi realtime… izinkan akses lokasi bila diminta browser.",
    });
    const onPosition = (pos: GeolocationPosition) => {
        if (gen !== generation.current) return;
        const age = Date.now() - pos.timestamp;
        if (age > GPS_FRESH_MS || age < -10_000) {
          // Fix basi dari cache OS/browser: jangan dipakai, tunggu fix
          // segar berikutnya dari watch.
          setState((s) =>
            s.fixTimestamp && Date.now() - s.fixTimestamp <= GPS_FRESH_MS
              ? s
              : {
                  status: "stale",
                  message:
                    "Lokasi dari GPS masih data lama, sedang mengambil posisi terbaru… pastikan GPS HP aktif dan mode akurasi tinggi menyala.",
                }
          );
          return;
        }
        const fix: PendingFix = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp,
        };
        if (verifying.current) {
          pending.current = fix; // terbaru menang, tidak dibuang
          return;
        }
        void verify(fix, gen);
    };
    watchId.current = navigator.geolocation.watchPosition(
      onPosition,
      (err) => {
        if (gen !== generation.current) return;
        if (err.code === 1) {
          setState({
            status: "denied",
            message:
              "Izin lokasi ditolak. Ketuk ikon gembok/lokasi di address bar browser, izinkan Lokasi, lalu ketuk Perbarui Lokasi. Di HP juga aktifkan GPS dan izin lokasi untuk browser. Tanpa GPS presensi tidak terhitung.",
          });
        } else if (err.code === 3) {
          setState((s) =>
            s.fixTimestamp && Date.now() - s.fixTimestamp <= GPS_FRESH_MS
              ? s
              : {
                  status: "timeout",
                  message:
                    "GPS belum dapat posisi terbaru. Aktifkan GPS HP, pindah ke area terbuka, lalu ketuk Perbarui Lokasi.",
                }
          );
        } else {
          setState((s) =>
            s.fixTimestamp && Date.now() - s.fixTimestamp <= GPS_FRESH_MS
              ? s
              : {
                  status: "error",
                  message:
                    "Tidak dapat menemukan lokasi. Pastikan GPS HP aktif, mode akurasi tinggi menyala, lalu ketuk Perbarui Lokasi.",
                }
          );
        }
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
    // Diam di tempat pun fix diperbarui berkala, bukan menua jadi basi.
    refreshTimer.current = setInterval(() => {
      if (gen !== generation.current || document.visibilityState !== "visible")
        return;
      navigator.geolocation.getCurrentPosition(onPosition, () => {}, {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0,
      });
    }, 15_000);
  }, [stop, verify]);

  useEffect(() => {
    if (autoStart) start();
    return stop;
  }, [autoStart, start, stop]);

  // Halaman kembali dibuka dari background/bfcache (PWA sesudah pulang):
  // ambil fix baru, jangan tampilkan posisi sebelum pergi.
  useEffect(() => {
    if (!autoStart) return;
    const refresh = () => {
      if (document.visibilityState === "visible") start();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [autoStart, start]);

  // Detik berjalan + kedaluwarsa inside bila fix menua.
  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      setState((s) => {
        if (
          s.fixTimestamp &&
          now - s.fixTimestamp > GPS_FRESH_MS &&
          s.status !== "stale" &&
          s.status !== "denied"
        ) {
          return {
            status: "stale",
            message:
              "Posisi GPS sudah lebih dari 30 detik dan tidak dipakai lagi. Sedang menunggu posisi terbaru… ketuk Perbarui Lokasi bila tidak berubah.",
          };
        }
        return s;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const fixAgeMs =
    state.fixTimestamp !== undefined ? nowMs - state.fixTimestamp : undefined;
  const fresh = fixAgeMs !== undefined && fixAgeMs <= GPS_FRESH_MS;

  return {
    state,
    start,
    stop,
    inside: state.status === "inside" && fresh,
    fresh,
    fixAgeSeconds:
      fixAgeMs !== undefined ? Math.max(0, Math.floor(fixAgeMs / 1000)) : undefined,
  };
}
