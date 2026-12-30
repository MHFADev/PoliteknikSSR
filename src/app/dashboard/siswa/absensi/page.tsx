"use client";


import { useEffect, useState } from "react";
import { QRScanner } from "@/components/qr/QRScanner";
import { Card } from "@/components/ui/Card";
import { Clock } from "@coolicons/react";
import { useGpsCheck } from "@/components/attendance/useGpsCheck";
import { GpsStatusCard } from "@/components/attendance/GpsStatusCard";
import { AutoGpsCheckin } from "@/components/attendance/AutoGpsCheckin";
import { getAttendanceSettings } from "@/actions/attendance";
import styles from "@/styles/pages/dashboard/siswa/Absensi.module.css";

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function LiveClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const wib = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
  return (
    <div style={{ textAlign: "center", padding: "0.75rem 1rem", background: "linear-gradient(135deg, #0F172A 0%, #1E293B 100%)", borderRadius: "1rem", color: "#fff" }}>
      <div style={{ fontSize: "0.75rem", opacity: 0.6, marginBottom: "0.15rem" }}>
        {DAYS[wib.getDay()]}, {wib.getDate()} {MONTHS[wib.getMonth()]} {wib.getFullYear()}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem" }}>
        <Clock className="h-5 w-5" style={{ opacity: 0.7 }} />
        <span style={{ fontSize: "2rem", fontWeight: 700, fontVariantNumeric: "tabular-nums", letterSpacing: "0.05em" }}>
          {String(wib.getHours()).padStart(2, "0")}:{String(wib.getMinutes()).padStart(2, "0")}:{String(wib.getSeconds()).padStart(2, "0")}
        </span>
        <span style={{ fontSize: "0.7rem", opacity: 0.5 }}>WIB</span>
      </div>
    </div>
  );
}

export default function SiswaAbsensiPage() {
  const gpsCheck = useGpsCheck(true);
  const { state: gps, start, inside } = gpsCheck;
  const [schedule, setSchedule] = useState<string | null>(null);

  useEffect(() => {
    getAttendanceSettings()
      .then((s) =>
        setSchedule(
          `Jam masuk ${s.entryTime} • terlambat mulai ${s.lateTime} • scan ditutup ${s.checkoutTime} WIB`
        )
      )
      .catch(() => setSchedule(null));
  }, []);

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <h1>Absensi GPS Otomatis</h1>
        <p>
          Buka halaman ini di titik lokasi PKL, izinkan akses lokasi, dan
          presensi tercatat otomatis tanpa scan. Di luar radius presensi
          tidak terhitung — scan QR di bawah tetap bisa sebagai cadangan.
        </p>
        {schedule && <p style={{ fontWeight: 600 }}>{schedule}</p>}
      </div>

      <LiveClock />

      <AutoGpsCheckin externalGps={gpsCheck} />

      <Card className={styles.scannerCard}>
        <QRScanner
          gpsReady={inside}
          gpsDisabledReason={
            inside
              ? undefined
              : gps.status === "outside"
                ? `Di luar radius (${gps.distanceMeters ?? "?"} m dari titik, radius ${gps.radiusMeters ?? "?"} m)`
                : "Menunggu GPS di dalam radius…"
          }
          coords={
            gps.latitude !== undefined && gps.longitude !== undefined
              ? {
                  latitude: gps.latitude,
                  longitude: gps.longitude,
                  accuracy: gps.accuracyMeters,
                  fixTimestamp: gps.fixTimestamp,
                }
              : undefined
          }
        />
      </Card>
    </div>
  );
}
