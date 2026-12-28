"use client";
import { GraduationCap, Compass, ShieldCheck, Crown, Key } from "@coolicons/react";
import { roleMeta, type AppRole } from "@/lib/role-meta";
import type { AppIcon } from "@/components/ui/Icon";

export const ROLE_ICONS: Record<AppRole, AppIcon> = {
  siswa: GraduationCap,
  pembimbing: Compass,
  admin: ShieldCheck,
  owner: Crown,
  root: Key,
};
export function RoleIcon({ role, className = "h-4 w-4" }: { role: string; className?: string }) {
  const Icon = ROLE_ICONS[role as AppRole] ?? GraduationCap;
  return <Icon className={className} aria-hidden="true" />;
}
export function RoleBadge({ role, size = "sm" }: { role: string; size?: "sm" | "md" }) {
  const meta = roleMeta(role);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: meta.bg, color: meta.color, border: `1px solid ${meta.color}33`, borderRadius: 999, padding: size === "sm" ? "2px 10px" : "4px 12px", fontSize: size === "sm" ? 12 : 14, fontWeight: 600, whiteSpace: "nowrap" }}>
      <RoleIcon role={role} className="h-4 w-4" /> {meta.label}
    </span>
  );
}
