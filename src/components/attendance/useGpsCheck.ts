"use client";

/*
 * useGpsCheck — status GPS hidup untuk presensi.
 * watchPosition akurasi tinggi; tiap posisi baru diverifikasi ke server
 * (jarak/radius dihitung server, client hanya menampilkan). Keadaan:
 * idle (belum minta izin) -> locating -> inside/outside/accuracy/
 * denied/unavailable/timeout/no-location. Tidak ada jalan pintas:
 * presensi hanya aktif saat inside.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { verifyAttendanceLocation } from "@/actions/location";

export type GpsStatus =
  | "idle"
  | "locating"
  | "inside"
  | "outside"
  | "accuracy"
  | "denied"
  | "unavailable"
  | "timeout"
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
}

const INITIAL: GpsState = {
  status: "idle",
  message:
    "Presensi wajib memakai GPS. Ketuk tombol di bawah, izinkan akses lokasi, dan pastikan kamu berada di titik lokasi PKL.",
};

export function useGpsCheck(autoStart = true) {
  const [state, setState] = useState<GpsState>(INITIAL);
  const watchId = useRef<number | null>(null);
  const lastVerify = useRef(0);
  const verifying = useRef(false);

  const stop = useCallback(() => {
    if (watchId.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation?.clearWatch(watchId.current);
      watchId.current = null;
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
    setState((s) => ({
      ...s,
      status: "locating",
      message: "Mencari sinyal GPS… izinkan akses lokasi bila diminta browser.",
    }));
    watchId.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const now = Date.now();
        // Verifikasi server maksimal ~1x/1,5 detik agar tidak membanjiri.
        if (verifying.current || now - lastVerify.current < 1500) {
          setState((s) => ({
            ...s,
            latitude,
            longitude,
            accuracyMeters: Math.round(accuracy),
          }));
          return;
        }
        verifying.current = true;
        lastVerify.current = now;
        try {
          const result = await verifyAttendanceLocation(latitude, longitude, accuracy);
          setState({
            status: result.allowed
              ? "inside"
              : result.reason === "accuracy"
                ? "accuracy"
                : result.reason === "no-location"
                  ? "no-location"
                  : "outside",
            message: result.message,
            latitude,
            longitude,
            accuracyMeters: result.accuracyMeters ?? Math.round(accuracy),
            distanceMeters: result.distanceMeters,
            radiusMeters: result.radiusMeters,
            locationName: result.locationName,
          });
        } catch {
          setState((s) => ({
            ...s,
            status: "error",
            message: "Gagal memverifikasi lokasi ke server. Periksa koneksi lalu coba lagi.",
            latitude,
            longitude,
            accuracyMeters: Math.round(accuracy),
          }));
        } finally {
          verifying.current = false;
        }
      },
      (err) => {
        if (err.code === 1) {
          setState({
            status: "denied",
            message:
              "Izin lokasi ditolak. Ketuk ikon gembok/lokasi di address bar browser, izinkan Lokasi, lalu ketuk Coba Lagi. Tanpa GPS presensi tidak terhitung.",
          });
        } else if (err.code === 3) {
          setState((s) => ({
            ...s,
            status: s.latitude ? s.status : "timeout",
            message:
              "GPS belum dapat posisi. Aktifkan GPS HP, pindah ke area terbuka, lalu coba lagi.",
          }));
        } else {
          setState((s) => ({
            ...s,
            status: s.latitude ? s.status : "error",
            message:
              "Tidak dapat menemukan lokasi. Pastikan GPS HP aktif dan mode akurasi tinggi menyala.",
          }));
        }
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  }, [stop]);

  useEffect(() => {
    if (autoStart) start();
    return stop;
  }, [autoStart, start, stop]);

  return { state, start, stop, inside: state.status === "inside" };
}
