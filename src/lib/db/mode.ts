/*
 * mode.ts — Mode database aplikasi (server-only).
 * - "neon"  : DATABASE_URL terisi → Neon Postgres via pg.
 * - "demo"  : PKL_DEMO_MODE=1 → store in-memory berisi data contoh
 *             (untuk uji UI/harness; data hilang saat restart,
 *             TIDAK untuk produksi).
 * - "setup" : tidak ada DATABASE_URL → halaman publik tetap tampil
 *             dengan pesan setup, tidak crash, tidak ada data palsu.
 */

export type DbMode = "neon" | "demo" | "setup";

export function getDbMode(): DbMode {
  if (process.env.DATABASE_URL) return "neon";
  if (process.env.PKL_DEMO_MODE === "1") return "demo";
  return "setup";
}

export function isDemoMode(): boolean {
  return getDbMode() === "demo";
}

export const SETUP_MESSAGE =
  "Database belum terhubung. Isi DATABASE_URL (connection string Neon) " +
  "di environment server, jalankan db/neon-schema.sql di Neon, lalu " +
  "restart aplikasi. Untuk mencoba UI tanpa database, set PKL_DEMO_MODE=1.";
