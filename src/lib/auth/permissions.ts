import type { Role } from "./guard-rules";

export const PERMISSIONS = [
  { key: "users.manage", label: "Kelola pengguna", description: "Melihat daftar pengguna, menyetujui pendaftaran, dan memakai menu aksi pengguna." },
  { key: "access.manage", label: "Atur hak akses pengguna", description: "Memberi atau mencabut hak akses pengguna lain. Hanya owner yang bisa memberikan hak ini." },
  { key: "locations.manage", label: "Lokasi GPS & jadwal", description: "Mengatur titik lokasi presensi, radius, dan jadwal masuk/pulang." },
  { key: "announcements.manage", label: "Pengumuman & broadcast", description: "Membuat dan mengirim pengumuman ke pengguna." },
  { key: "export.data", label: "Ekspor data", description: "Mengunduh data presensi, izin, dan logbook." },
  { key: "certificates.manage", label: "Sertifikat & nilai", description: "Mengelola sertifikat dan nilai peserta PKL." },
  { key: "review.leave", label: "Review izin/sakit", description: "Menyetujui atau menolak pengajuan izin dan sakit." },
  { key: "review.logbook", label: "Review logbook", description: "Memeriksa dan memberi nilai/feedback logbook." },
  { key: "qr.generate", label: "Generate QR presensi", description: "Membuat QR yang discan siswa untuk presensi." },
  { key: "calendar.manage", label: "Kelola kalender", description: "Menambah dan mengubah libur/event kalender PKL." },
  { key: "classes.manage", label: "Kelola kelas & jurusan", description: "Mengatur kelas, jurusan, dan nama sekolah per jurusan." },
  { key: "attendance.view", label: "Lihat rekap absensi", description: "Melihat rekap kehadiran peserta PKL." },
] as const;
export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key) as PermissionKey[];
export type CustomPermissions = Partial<Record<PermissionKey, boolean>> | null;

// Admin default dapat semua hak operasional, tetapi TIDAK otomatis bisa
// mengatur hak akses orang lain. access.manage harus diberikan owner.
const ADMIN_DEFAULT: PermissionKey[] = PERMISSION_KEYS.filter((k) => k !== "access.manage");
const PEMBIMBING_DEFAULT: PermissionKey[] = ["review.leave", "review.logbook", "qr.generate", "certificates.manage", "attendance.view"];

export function defaultPermissions(role: Role): PermissionKey[] {
  if (role === "owner" || role === "root" || role === "admin") return [...ADMIN_DEFAULT];
  if (role === "pembimbing") return [...PEMBIMBING_DEFAULT];
  return [];
}
/** Override per user menang atas default role; null/kosong = ikut role. Owner/root selalu penuh. */
export function effectivePermissions(role: Role, custom: unknown): PermissionKey[] {
  if (role === "owner" || role === "root") return [...PERMISSION_KEYS];
  const set = new Set(defaultPermissions(role));
  if (custom && typeof custom === "object") {
    for (const key of PERMISSION_KEYS) {
      const v = (custom as Record<string, unknown>)[key];
      if (v === true) set.add(key);
      if (v === false) set.delete(key);
    }
  }
  return [...set];
}
export function hasPermission(role: Role, custom: unknown, key: PermissionKey): boolean {
  return effectivePermissions(role, custom).includes(key);
}
export function sanitizeCustomPermissions(input: unknown): CustomPermissions {
  if (!input || typeof input !== "object") return null;
  const out: Partial<Record<PermissionKey, boolean>> = {};
  for (const key of PERMISSION_KEYS) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v === "boolean") out[key] = v;
  }
  return Object.keys(out).length ? out : null;
}
