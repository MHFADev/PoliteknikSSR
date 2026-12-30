"use client";
import { CircleCheck, ClockWarning, FileCheck, Umbrella, CircleClose, Sun, Flag } from "@coolicons/react";
import { ATTENDANCE_STATUS_META, CALENDAR_EVENT_META, type AttendanceStatusKey } from "@/lib/attendance-status";
import type { AppIcon } from "@/components/ui/Icon";

export type StatusKey = AttendanceStatusKey | "event";

/** Icon Sakit sesuai referensi Hilmi: lingkaran penuh + salib putih di tengah,
 *  dikelilingi ring. Warna lingkaran mengikuti warna status (sky). */
function SakitIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="10.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="8.7" fill="currentColor" />
      <path d="M10.1 6.8h3.8v3.3h3.3v3.8h-3.3v3.3h-3.8v-3.3H6.8v-3.8h3.3z" fill="#fff" />
    </svg>
  );
}
export const STATUS_ICONS: Record<StatusKey, AppIcon> = {
  hadir: CircleCheck,
  telat: ClockWarning,
  izin: FileCheck,
  sakit: SakitIcon,
  cuti: Umbrella,
  alfa: CircleClose,
  libur: Sun,
  event: Flag,
};
export function StatusIcon({ status, className = "h-4 w-4" }: { status: string; className?: string }) {
  const Icon = STATUS_ICONS[status as StatusKey] ?? CircleCheck;
  return <Icon className={className} aria-hidden="true" />;
}
export function statusMeta(status: string) {
  if (status === "event") return CALENDAR_EVENT_META;
  return ATTENDANCE_STATUS_META[status as AttendanceStatusKey] ?? ATTENDANCE_STATUS_META.hadir;
}
export function StatusBadge({ status, label, count }: { status: string; label?: string; count?: number }) {
  const meta = statusMeta(status);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: meta.bg, color: meta.text, border: `1px solid ${meta.border}33`, borderRadius: 999, padding: "2px 10px", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>
      <StatusIcon status={status} /> {label ?? meta.label}{count !== undefined ? ` ${count}` : ""}
    </span>
  );
}
