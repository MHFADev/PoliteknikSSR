/*
 * admin-guard-rules.ts — Aturan murni guard admin (tanpa I/O, bisa diuji unit).
 * Lihat admin-guard.ts untuk pemeriksaan sesi + profiles.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export const ASSIGNABLE_ROLES = [
  "siswa",
  "pembimbing",
  "admin",
  "owner",
  "root",
] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

/** Aturan password app saat ini (register/profil/tambah siswa): min 6. */
export const MIN_PASSWORD_LENGTH = 6;

/**
 * Keputusan murni (tanpa I/O) supaya bisa diuji unit:
 * kembalikan pesan error, atau null kalau boleh.
 */
export function authorizeTargetAction(input: {
  callerId: string;
  callerRole: string;
  targetId: string;
  targetRole: string | null;
  /** Role baru bila aksi ubah role. */
  newRole?: string;
  /** Aksi yang tidak boleh ke diri sendiri. */
  selfForbidden?: boolean;
}): string | null {
  const { callerId, callerRole, targetId, targetRole, newRole } = input;

  if (!["admin", "owner", "root"].includes(callerRole)) {
    return "Akses ditolak: hanya admin yang bisa melakukan aksi ini.";
  }
  if (input.selfForbidden && callerId === targetId) {
    return "Tidak bisa melakukan aksi ini ke akun sendiri.";
  }
  const callerIsOwnerTier = callerRole === "owner" || callerRole === "root";
  if (
    (targetRole === "owner" || targetRole === "root") &&
    !callerIsOwnerTier
  ) {
    return "Akses ditolak: akun owner/root hanya bisa dikelola owner/root.";
  }
  if (newRole !== undefined) {
    if (!ASSIGNABLE_ROLES.includes(newRole as AssignableRole)) {
      return "Role tidak valid.";
    }
    if (newRole === "owner" && !callerIsOwnerTier) {
      return "Akses ditolak: hanya owner/root yang bisa memberi role owner.";
    }
    if (newRole === "root" && callerRole !== "root") {
      return "Akses ditolak: hanya root yang bisa memberi role root.";
    }
  }
  return null;
}

