export const dynamic = "force-dynamic";

// ============================================================
// PembimbingSettingsPage — Halaman Pengaturan untuk role Pembimbing
// ============================================================
// Halaman ini menampilkan formulir pengaturan untuk pembimbing,
// termasuk notifikasi pengajuan izin, kegiatan harian, tampilan
// default, dan jumlah item per halaman.
//
// Komponen ini adalah thin wrapper yang hanya mengatur layout
// halaman, sedangkan logika form ada di SettingsForm.
// ============================================================

import { SettingsForm } from "@/components/profile/SettingsForm";

export default function PembimbingSettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-4 sm:mb-6">
        <h1 className="text-xl font-bold text-ink sm:text-2xl">Pengaturan</h1>
        <p className="text-sm text-ink-muted">
          Sesuaikan pengalaman aplikasi sesuai preferensi kamu.
        </p>
      </div>
      <SettingsForm role="pembimbing" />
    </div>
  );
}
