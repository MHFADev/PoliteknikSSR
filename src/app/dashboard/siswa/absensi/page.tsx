"use client";

import { useEffect, useState, useCallback } from "react";
import { QRScanner } from "@/components/qr/QRScanner";
import { Card, CardHeader } from "@/components/ui/Card";
import {
  Clock,
  MapPin,
  Spinner as Loader2,
  ShieldOff,
  CircleCheck as CheckCircle2,
  TriangleWarning as AlertTriangle,
  GraduationCap,
  UserSettingsCorner as UserCog,
  Reload as RefreshCw,
} from "@coolicons/react";
import { verifyAttendanceLocation, hasLocationsConfigured } from "@/actions/location";
import { getMyMentor } from "@/actions/student-mentors";
import styles from "@/styles/pages/dashboard/siswa/Absensi.module.css";

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function LiveClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div data-tour="absensi-clock" style={{ textAlign: "center", padding: "0.75rem 1rem", background: "linear-gradient(135deg, #0F172A 0%, #1E293B 100%)", borderRadius: "1rem", color: "#fff" }}>
      <div style={{ fontSize: "0.75rem", opacity: 0.6, marginBottom: "0.15rem" }}>
        {DAYS[now.getDay()]}, {now.getDate()} {MONTHS[now.getMonth()]} {now.getFullYear()}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem" }}>
        <Clock className="h-5 w-5" style={{ opacity: 0.7 }} />
        <span style={{ fontSize: "2rem", fontWeight: 700, fontVariantNumeric: "tabular-nums", letterSpacing: "0.05em" }}>
          {String(now.getHours()).padStart(2, "0")}:{String(now.getMinutes()).padStart(2, "0")}:{String(now.getSeconds()).padStart(2, "0")}
        </span>
        <span style={{ fontSize: "0.7rem", opacity: 0.5 }}>WIB</span>
      </div>
    </div>
  );
}

type GpsState = "loading" | "granted" | "denied" | "unavailable" | "outside" | "error";

export default function SiswaAbsensiPage() {
  const [gpsState, setGpsState] = useState<GpsState>("loading");
  const [gpsMsg, setGpsMsg] = useState("");
  const [gpsReady, setGpsReady] = useState(false);
  const [mentorCheck, setMentorCheck] = useState<"loading" | "no-mentor" | "ok">("loading");
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    getMyMentor().then((m) => {
      setMentorCheck(m ? "ok" : "no-mentor");
    });
  }, []);

  const runCheck = useCallback(async () => {
    setChecking(true);
    try {
      const hasLoc = await hasLocationsConfigured();
      if (!hasLoc) {
        setGpsState("unavailable");
        setGpsReady(true);
        return;
      }

      if (typeof window === "undefined" || !navigator.geolocation) {
        setGpsState("unavailable");
        setGpsMsg("Geolocation tidak didukung browser ini.");
        setGpsReady(true);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const result = await verifyAttendanceLocation(pos.coords.latitude, pos.coords.longitude);
          if (result.allowed) {
            setGpsState("granted");
            setGpsReady(true);
          } else {
            setGpsState("outside");
            setGpsMsg(`Anda berada di luar area yang diizinkan (${result.locationName || "kampus"}).`);
            setGpsReady(true);
          }
        },
        (err) => {
          if (err.code === 1) {
            setGpsState("denied");
            setGpsMsg("Izin lokasi ditolak. Izinkan akses lokasi di pengaturan browser.");
          } else if (err.code === 2) {
            setGpsState("error");
            setGpsMsg("Tidak dapat menemukan lokasi. Pastikan GPS aktif.");
          } else if (err.code === 3) {
            setGpsState("error");
            setGpsMsg("Waktu pencarian lokasi habis. Coba lagi.");
          } else {
            setGpsState("error");
            setGpsMsg("Gagal mendapatkan lokasi.");
          }
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    } catch {
      setGpsState("error");
      setGpsReady(true);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (mentorCheck !== "ok") return;
    runCheck();
  }, [mentorCheck, runCheck]);

  function renderGpsBanner() {
    switch (gpsState) {
      case "loading":
        return (
          <div className={styles.gpsBanner + " " + styles.gpsLoading}>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Memeriksa lokasi...</span>
          </div>
        );
      case "granted":
        return (
          <div className={styles.gpsBanner + " " + styles.gpsSuccess}>
            <CheckCircle2 className="h-4 w-4" />
            <span>Lokasi terverifikasi — Silakan scan QR</span>
          </div>
        );
      case "denied":
        return (
          <div className={styles.gpsBanner + " " + styles.gpsError}>
            <ShieldOff className="h-4 w-4" />
            <span>{gpsMsg}</span>
          </div>
        );
      case "outside":
        return (
          <div className={styles.gpsBanner + " " + styles.gpsWarning}>
            <MapPin className="h-4 w-4" />
            <span>{gpsMsg} — Anda tetap bisa scan, laporkan ke pembimbing jika perlu.</span>
          </div>
        );
      case "unavailable":
        return (
          <div className={styles.gpsBanner + " " + styles.gpsWarning}>
            <AlertTriangle className="h-4 w-4" />
            <span>Lokasi tidak dikonfigurasi — Scan QR tetap bisa dilakukan</span>
          </div>
        );
      case "error":
        return (
          <div className={styles.gpsBanner + " " + styles.gpsError}>
            <AlertTriangle className="h-4 w-4" />
            <span>{gpsMsg || "Gagal verifikasi lokasi."}</span>
          </div>
        );
    }
  }

  if (mentorCheck === "no-mentor") {
    return (
      <div className={styles.pageContainer}>
        <div className={styles.pageHeader}>
          <h1>Absensi QR</h1>
          <p>Scan QR yang ditampilkan admin untuk mencatat kehadiran hari ini.</p>
        </div>

        <LiveClock />

        <div data-tour="absensi-gps">
          <div className={styles.gpsBanner + " " + styles.gpsWarning}>
            <AlertTriangle className="h-4 w-4" />
            <span>Verifikasi lokasi tidak aktif (belum punya pembimbing) — Silakan scan QR langsung</span>
          </div>
        </div>

        <Card className={styles.scannerCard} data-tour="absensi-scan">
          <QRScanner gpsReady={true} />
        </Card>
      </div>
    );
  }

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <h1>Absensi QR</h1>
        <p>Scan QR yang ditampilkan admin untuk mencatat kehadiran hari ini.</p>
      </div>

      <LiveClock />

      <div data-tour="absensi-gps">{renderGpsBanner()}</div>

      {(["denied", "error", "outside"].includes(gpsState)) && (
        <div className="flex justify-center mt-2">
          <button
            onClick={runCheck}
            disabled={checking}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-outline bg-card text-deep hover:bg-muted transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} />
            {checking ? "Memeriksa..." : "Cek Ulang Lokasi"}
          </button>
        </div>
      )}

      <Card className={styles.scannerCard} data-tour="absensi-scan">
        <QRScanner gpsReady={gpsReady} />
      </Card>
    </div>
  );
}