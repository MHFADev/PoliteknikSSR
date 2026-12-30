import Link from "next/link";

export const metadata = { title: "Syarat & Ketentuan — PKL Politeknik SSR" };

export default function SyaratPage() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "32px 20px 64px", lineHeight: 1.7, color: "#0f172a" }}>
      <h1 style={{ fontSize: 28, marginBottom: 8 }}>Syarat &amp; Ketentuan</h1>
      <p style={{ color: "#475569" }}>Website Manajemen PKL Politeknik SSR</p>
      <ol style={{ paddingLeft: 22, display: "grid", gap: 12, marginTop: 24 }}>
        <li>Akun hanya untuk peserta PKL, pembimbing, dan pengelola yang terdaftar. Data yang diisi saat pendaftaran harus benar dan milik sendiri.</li>
        <li>Presensi wajib dilakukan sendiri di lokasi PKL yang ditentukan. Memalsukan lokasi, menitipkan presensi, atau memakai akun orang lain dilarang.</li>
        <li>Logbook, izin/sakit, dan dokumen yang diunggah harus sesuai keadaan sebenarnya.</li>
        <li>Kata sandi bersifat pribadi. Pengelola tidak pernah meminta kata sandi lewat chat.</li>
        <li>Data presensi, logbook, izin, dan nilai dipakai untuk keperluan administrasi PKL dan dapat diekspor oleh pengelola berwenang.</li>
        <li>Akun dapat diblokir atau dinonaktifkan pengelola bila melanggar ketentuan ini.</li>
      </ol>
      <p style={{ marginTop: 28 }}>
        <Link href="/register" style={{ color: "#2563eb", fontWeight: 700, display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 4px" }}>Kembali ke pendaftaran</Link>
      </p>
    </main>
  );
}
