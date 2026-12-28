export type AppRole = "siswa" | "pembimbing" | "admin" | "owner" | "root";
export const ROLE_META: Record<AppRole, { label: string; color: string; bg: string }> = {
  siswa: { label: "Siswa", color: "#1d4ed8", bg: "#dbeafe" },
  pembimbing: { label: "Pembimbing", color: "#0369A1", bg: "#F0F9FF" },
  admin: { label: "Admin", color: "#B45309", bg: "#FFFBEB" },
  owner: { label: "Owner", color: "#6D28D9", bg: "#F5F3FF" },
  root: { label: "Root", color: "#B91C1C", bg: "#FEF2F2" },
};
export function roleMeta(role: string) {
  return ROLE_META[role as AppRole] ?? { label: role, color: "#4B5563", bg: "#F3F4F6" };
}
