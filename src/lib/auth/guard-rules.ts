/*
 * guard-rules.ts — Aturan murni otorisasi (tanpa I/O, bisa diuji unit).
 * Role SELALU dari tabel profiles di server, tidak pernah dari
 * user_metadata / parameter client (metadata bisa diubah user sendiri).
 */

export const ALL_ROLES = ["siswa", "pembimbing", "admin", "owner", "root"] as const;
export type Role = (typeof ALL_ROLES)[number];

/** Role yang boleh lahir dari registrasi publik / complete-profile. */
export const REGISTER_ROLES = ["siswa", "pembimbing"] as const;
export type RegisterRole = (typeof REGISTER_ROLES)[number];

export const ADMIN_ROLES: Role[] = ["admin", "owner", "root"];
/** Role yang boleh mengelola konten & mereview (admin tier + pembimbing). */
export const STAFF_ROLES: Role[] = ["pembimbing", "admin", "owner", "root"];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ALL_ROLES as readonly string[]).includes(value);
}

export function isRegisterRole(value: unknown): value is RegisterRole {
  return value === "siswa" || value === "pembimbing";
}

/**
 * Keputusan murni: bolehkah profil ini menjalankan aksi untuk role tsb?
 * approved wajib true kecuali allowUnapproved (mis. complete-profile,
 * waiting-approval, tutorial awal).
 */
export function authorizeCaller(
  profile: { role?: unknown; approved?: unknown } | null | undefined,
  allowedRoles?: readonly Role[],
  opts?: { allowUnapproved?: boolean }
): boolean {
  if (!profile || !isRole(profile.role)) return false;
  if (!opts?.allowUnapproved && profile.approved !== true) return false;
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(profile.role)) {
    return false;
  }
  return true;
}

/** Dashboard tujuan per role (owner/root ke admin, bukan route 404). */
export function dashboardPathForRole(role: unknown): string {
  switch (role) {
    case "admin":
    case "owner":
    case "root":
      return "/dashboard/admin";
    case "pembimbing":
      return "/dashboard/pembimbing";
    default:
      return "/dashboard/siswa";
  }
}

/** Prefix dashboard yang boleh dibuka role ini. */
export function canOpenDashboard(role: unknown, pathname: string): boolean {
  if (!isRole(role)) return false;
  if (pathname.startsWith("/dashboard/admin")) return ADMIN_ROLES.includes(role);
  if (pathname.startsWith("/dashboard/pembimbing")) return role === "pembimbing";
  if (pathname.startsWith("/dashboard/siswa")) return role === "siswa";
  return true;
}

/** Jarak haversine meter; NaN bila koordinat tidak valid. */
export function haversineMeters(
  lat1: number, lon1: number, lat2: number, lon2: number
): number {
  const valid = [lat1, lon1, lat2, lon2].every(
    (v) => typeof v === "number" && Number.isFinite(v)
  );
  if (!valid || Math.abs(lat1) > 90 || Math.abs(lat2) > 90 ||
      Math.abs(lon1) > 180 || Math.abs(lon2) > 180) return NaN;
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function isValidCoordinates(lat: unknown, lon: unknown): boolean {
  return (
    typeof lat === "number" && Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    typeof lon === "number" && Number.isFinite(lon) && Math.abs(lon) <= 180 &&
    !(lat === 0 && lon === 0)
  );
}
