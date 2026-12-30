import Link from "next/link";

export const metadata = { title: "Halaman Tidak Ditemukan — PKL Politeknik SSR" };

export default function NotFound() {
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
      <div>
        <p style={{ fontSize: 56, fontWeight: 800, color: "#2563eb", margin: 0 }}>404</p>
        <h1 style={{ fontSize: 22, margin: "8px 0" }}>Halaman tidak ditemukan</h1>
        <p style={{ color: "#475569", margin: "0 0 20px" }}>Alamat yang kamu buka tidak ada atau sudah dipindah.</p>
        <Link href="/login" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 20px", borderRadius: 12, background: "#2563eb", color: "#fff", fontWeight: 700, textDecoration: "none" }}>
          Kembali ke halaman masuk
        </Link>
      </div>
    </main>
  );
}
