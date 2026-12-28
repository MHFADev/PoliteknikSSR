export const dynamic = "force-dynamic";

// ============================================================
// AdminSettingsPage — Halaman Pengaturan untuk role Admin
// ============================================================
// Pengaturan akun admin. Setting presensi/lokasi/jadwal/QR TIDAK di
// sini — satu rumah resmi halaman Lokasi GPS (tautan di SettingsForm).
//
// Komponen ini adalah thin wrapper yang hanya mengatur layout
// halaman, sedangkan logika form ada di SettingsForm.
// ============================================================

import { SettingsForm } from "@/components/profile/SettingsForm";

export default function AdminSettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-4 sm:mb-6">
        <h1 className="text-xl font-bold text-ink sm:text-2xl">
          Pengaturan
        </h1>
        <p className="text-sm text-ink-muted">
          Sesuaikan pengalaman aplikasi sesuai preferensi kamu
        </p>
      </div>
      <SettingsForm role="admin" />
    </div>
  );
}
