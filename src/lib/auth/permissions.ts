import type { Role } from "./guard-rules";

export const PERMISSIONS = [
  { key: "users.manage", label: "Kelola pengguna" },
  { key: "locations.manage", label: "Lokasi GPS & jadwal" },
  { key: "announcements.manage", label: "Pengumuman & broadcast" },
  { key: "export.data", label: "Ekspor data" },
  { key: "certificates.manage", label: "Sertifikat & nilai" },
  { key: "review.leave", label: "Review izin/sakit" },
  { key: "review.logbook", label: "Review logbook" },
  { key: "qr.generate", label: "Generate QR presensi" },
  { key: "calendar.manage", label: "Kelola kalender" },
  { key: "classes.manage", label: "Kelola kelas & jurusan" },
  { key: "attendance.view", label: "Lihat rekap absensi" },
] as const;
export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key) as PermissionKey[];
export type CustomPermissions = Partial<Record<PermissionKey, boolean>> | null;

const ADMIN_DEFAULT: PermissionKey[] = [...PERMISSION_KEYS];
const PEMBIMBING_DEFAULT: PermissionKey[] = ["review.leave", "review.logbook", "qr.generate", "certificates.manage"];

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
