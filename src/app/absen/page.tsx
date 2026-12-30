"use client";


/*
 * /absen?t=TOKEN — tujuan QR presensi yang discan kamera HP.
 * Belum login: middleware mengarahkan ke /login?redirectedFrom=/absen?t=…
 * dan sesudah login (email/Google) kembali ke sini. Sudah login sebagai
 * siswa approved: cek GPS hidup, tombol presensi aktif hanya di dalam
 * radius, lalu submit token + koordinat + akurasi ke server.
 */
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CircleCheck as CheckCircle2,
  CircleClose as XCircle,
  QrCode,
} from "@coolicons/react";
import { submitAttendance } from "@/actions/attendance";
import { useGpsCheck } from "@/components/attendance/useGpsCheck";
import { GpsStatusCard } from "@/components/attendance/GpsStatusCard";
import { Button } from "@/components/ui/Button";

function AbsenForm() {
  const params = useSearchParams();
  const token = params.get("t") ?? "";
  const { state: gps, start, inside } = useGpsCheck(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function handleSubmit() {
    if (!token || !inside || gps.latitude === undefined || gps.longitude === undefined) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await submitAttendance(
        token,
        new Date().toISOString(),
        gps.latitude,
        gps.longitude,
        gps.accuracyMeters,
        gps.fixTimestamp
      );
      setResult({ ok: !!res.success, message: res.message });
    } catch {
      setResult({
        ok: false,
        message: "Gagal menghubungi server. Periksa koneksi lalu coba lagi.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        justifyContent: "center",
        padding: "1rem",
        background: "var(--bg-app, #F8FAFC)",
      }}
    >
      <div style={{ width: "100%", maxWidth: 480, display: "flex", flexDirection: "column", gap: "1rem", paddingTop: "1.5rem" }}>
        <div style={{ textAlign: "center" }}>
          <QrCode className="h-10 w-10" style={{ margin: "0 auto" }} />
          <h1 style={{ fontSize: "1.4rem", fontWeight: 700, margin: "0.5rem 0 0.25rem" }}>
            Presensi PKL
          </h1>
          <p style={{ color: "#475569", fontSize: "0.9rem", margin: 0 }}>
            QR terbaca. Presensi terhitung hanya bila GPS kamu berada di
            dalam radius titik lokasi PKL.
          </p>
        </div>

        {!token ? (
          <div
            role="alert"
            style={{
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#991B1B",
              borderRadius: 12,
              padding: "0.875rem 1rem",
              fontSize: "0.9rem",
            }}
          >
            QR ini tidak membawa token presensi. Scan QR resmi yang
            ditampilkan admin/pembimbing hari ini.
          </div>
        ) : (
          <>
            <GpsStatusCard state={gps} onRetry={start} />
            {result && (
              <div
                role="alert"
                style={{
                  display: "flex",
                  gap: "0.5rem",
                  alignItems: "flex-start",
                  background: result.ok ? "#ECFDF5" : "#FEF2F2",
                  border: `1px solid ${result.ok ? "#A7F3D0" : "#FECACA"}`,
                  color: result.ok ? "#065F46" : "#991B1B",
                  borderRadius: 12,
                  padding: "0.875rem 1rem",
                  fontSize: "0.9rem",
                  fontWeight: 600,
                }}
              >
                {result.ok ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : (
                  <XCircle className="h-5 w-5" />
                )}
                <span>{result.message}</span>
              </div>
            )}
            <Button
              variant="blue"
              onClick={handleSubmit}
              disabled={!inside || busy || result?.ok}
              style={{ minHeight: 52, width: "100%" }}
            >
              {busy
                ? "Mencatat presensi…"
                : result?.ok
                  ? "Presensi tercatat"
                  : inside
                    ? "Absen Sekarang"
                    : gps.status === "outside"
                      ? `Belum bisa absen — ${gps.distanceMeters ?? "?"} m dari titik (radius ${gps.radiusMeters ?? "?"} m)`
                      : "Menunggu GPS di dalam radius…"}
            </Button>
          </>
        )}

        <Link
          href="/dashboard/siswa/absensi"
          style={{ textAlign: "center", fontSize: "0.85rem", fontWeight: 600 }}
        >
          Buka halaman Absensi QR
        </Link>
      </div>
    </main>
  );
}

export default function AbsenPage() {
  return (
    <Suspense>
      <AbsenForm />
    </Suspense>
  );
}
