export const dynamic = "force-dynamic";

// ============================================================
// PembimbingProfilePage — Halaman Profil untuk role Pembimbing
// ============================================================
// Halaman ini menampilkan formulir profil yang bisa digunakan
// oleh pembimbing untuk mengedit data diri dan mengganti password.
//
// Komponen ini adalah thin wrapper yang hanya mengatur layout
// halaman, sedangkan logika form ada di ProfileForm.
// ============================================================

import { ProfileForm } from "@/components/profile/ProfileForm";

export default function PembimbingProfilePage() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-4 sm:mb-6">
        <h1 className="text-xl font-bold text-ink sm:text-2xl">Profil Saya</h1>
        <p className="text-sm text-ink-muted">
          Kelola data diri dan password akun kamu.
        </p>
      </div>
      <ProfileForm />
    </div>
  );
}
