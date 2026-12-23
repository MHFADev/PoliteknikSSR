"use client";

import { useEffect, useState, useTransition } from "react";
import { motion } from "framer-motion";
import { Reload as RefreshCw, MapPin } from "@coolicons/react";
import Link from "next/link";
import { generateTodaySession } from "@/actions/qr";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { formatDate } from "@/lib/utils";
import type { AttendanceSession } from "@/lib/repositories";
import styles from "@/styles/components/qr/QRGeneratorCard.module.css";

export function QRGeneratorCard({
  initialSession,
  showSettings = true,
}: {
  initialSession: AttendanceSession | null;
  showSettings?: boolean;
}) {
  const [session, setSession] = useState(initialSession);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!session) return setQrImage(null);
    let cancelled = false;
    // Library qrcode hanya dimuat saat ada sesi QR yang perlu digambar.
    import("qrcode")
      .then(({ default: QRCode }) =>
        // QR berisi URL absen, bukan token mentah: scan pakai kamera HP
        // langsung membuka browser ke halaman presensi (login dulu bila
        // belum, lalu kembali ke sini). Token tetap HMAC umur sesi.
        QRCode.toDataURL(`${window.location.origin}/absen?t=${encodeURIComponent(session.token)}`, {
          margin: 1,
          width: 280,
          color: { dark: "#3572EF" },
        }),
      )
      .then((url) => {
        if (!cancelled) setQrImage(url);
      })
      .catch((err) => {
        console.error("Gagal membuat gambar QR:", err);
        if (!cancelled) setQrImage(null);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  function handleGenerate() {
    startTransition(async () => {
      const result = await generateTodaySession();
      if (result.data) setSession(result.data);
    });
  }

  return (
    <Card variant="flip7" className={styles.card}>
      <CardHeader
        title="QR Presensi Hari Ini"
        subtitle={
          session
            ? `Berlaku sampai ${formatDate(session.expiresAt ?? "", true)}`
            : "Belum ada sesi untuk hari ini"
        }
        action={
          <div style={{ display: "flex", gap: "0.5rem" }}>
            {showSettings && (
              <Link href="/dashboard/admin/lokasi" aria-label="Atur jadwal, durasi QR, dan lokasi GPS">
                <Button variant="outline">
                  <MapPin className="h-4 w-4" />
                </Button>
              </Link>
            )}
            <Button variant="blue" isLoading={isPending} onClick={handleGenerate}>
              <RefreshCw className="h-4 w-4" />
              {session ? "Generate Ulang" : "Generate QR"}
            </Button>
          </div>
        }
      />

      <div className={styles.qrDisplay}>
        {qrImage ? (
          <motion.img
            key={session?.id}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            src={qrImage}
            alt="QR Presensi"
            className={styles.qrImage}
          />
        ) : (
          <div className={styles.qrPlaceholder}>
            Klik &quot;Generate QR&quot; untuk membuat sesi presensi hari ini
          </div>
        )}
      </div>

      <p className={styles.helperText}>
        Jadwal, durasi QR, dan radius GPS diatur di halaman Lokasi GPS. Tampilkan QR ini di layar/proyektor. Siswa bisa scan pakai kamera HP
        (langsung membuka halaman absen) atau menu Absensi QR di dashboard.
        Presensi hanya terhitung bila GPS siswa di dalam radius lokasi PKL.
      </p>
    </Card>
  );
}