"use client";

/*
 * AutoGpsCheckin — presensi otomatis tanpa scan QR.
 * Siswa buka dashboard/absensi di HP: bila belum absen hari ini,
 * GPS dicari; begitu server menyatakan di dalam radius, presensi
 * dicatat sekali (server validasi jadwal + dedupe). Sudah absen =
 * tidak minta izin lokasi lagi. Scan QR tetap jalur cadangan.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, ClockWarning, MapPin } from "@coolicons/react";
import { useGpsCheck } from "./useGpsCheck";
import { GpsStatusCard } from "./GpsStatusCard";
import { autoCheckinByGps, getTodayAttendance } from "@/actions/attendance";

export interface TodayAttendance {
  status: string;
  time: string;
}

export function AutoGpsCheckin({
  initialToday,
}: {
  initialToday?: TodayAttendance | null;
}) {
  const router = useRouter();
  const [today, setToday] = useState<TodayAttendance | null | undefined>(
    initialToday
  );
  const [result, setResult] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const attempted = useRef(false);
  const { state: gps, start, stop, inside } = useGpsCheck(false);

  // Cek dulu sudah absen atau belum; jangan ganggu izin lokasi
  // kalau hari ini sudah tercatat.
  useEffect(() => {
    if (today !== undefined) {
      if (!today) start();
      return;
    }
    let alive = true;
    getTodayAttendance()
      .then((rec) => {
        if (!alive) return;
        setToday(rec);
        if (!rec) start();
      })
      .catch(() => {
        if (alive) start();
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (
      today ||
      attempted.current ||
      !inside ||
      gps.latitude === undefined ||
      gps.longitude === undefined
    )
      return;
    attempted.current = true;
    autoCheckinByGps(
      gps.latitude,
      gps.longitude,
      undefined,
      gps.accuracyMeters
    )
      .then((res) => {
        if (res.success) {
          setToday({ status: res.status ?? "hadir", time: res.time ?? "" });
          setResult(res.message);
          stop();
          router.refresh();
        } else if ((res as { already?: boolean }).already) {
          setToday({
            status: res.status ?? "hadir",
            time: res.time ?? "",
          });
          stop();
        } else {
          setFailed(res.message);
        }
      })
      .catch(() =>
        setFailed("Gagal mencatat presensi otomatis. Periksa koneksi, lalu coba lagi atau scan QR.")
      );
  }, [inside, gps.latitude, gps.longitude, gps.accuracyMeters, today, stop, router]);

  if (today) {
    const telat = today.status === "telat";
    const Icon = telat ? ClockWarning : CircleCheck;
    return (
      <div
        role="status"
        style={{
          background: telat ? "#FFFBEB" : "#ECFDF5",
          border: `1px solid ${telat ? "#FDE68A" : "#A7F3D0"}`,
          color: telat ? "#92400E" : "#065F46",
          borderRadius: 12,
          padding: "0.875rem 1rem",
          display: "flex",
          gap: "0.6rem",
          alignItems: "flex-start",
        }}
      >
        <Icon className="h-5 w-5" style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
            Sudah absen hari ini{today.time ? ` pukul ${today.time} WIB` : ""} —{" "}
            {telat ? "Terlambat" : "Masuk"}
          </div>
          <p style={{ fontSize: "0.85rem", lineHeight: 1.5, margin: "0.2rem 0 0" }}>
            {result ??
              "Presensi GPS otomatis tercatat. Tidak perlu scan QR lagi hari ini."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.45rem",
          fontWeight: 700,
          fontSize: "0.9rem",
          color: "#1d4ed8",
        }}
      >
        <MapPin className="h-5 w-5" />
        <span>Absen otomatis pakai GPS — tanpa scan</span>
      </div>
      <GpsStatusCard
        state={
          gps.status === "inside" && !failed
            ? {
                ...gps,
                message:
                  "Di dalam area PKL. Presensi otomatis sedang dicatat…",
              }
            : gps
        }
        onRetry={() => {
          attempted.current = false;
          setFailed(null);
          start();
        }}
      />
      {failed && (
        <p
          role="alert"
          style={{
            margin: 0,
            fontSize: "0.85rem",
            lineHeight: 1.5,
            color: "#991B1B",
            background: "#FEF2F2",
            border: "1px solid #FECACA",
            borderRadius: 12,
            padding: "0.7rem 0.9rem",
          }}
        >
          {failed} Ketuk Coba Lagi di kartu GPS, atau scan QR di bawah.
        </p>
      )}
    </div>
  );
}
