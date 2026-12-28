"use client";
import { CircleCheck, ClockWarning, FileCheck, MedicalCross, Umbrella, CircleClose, Sun, Flag } from "@coolicons/react";
import { ATTENDANCE_STATUS_META, CALENDAR_EVENT_META, type AttendanceStatusKey } from "@/lib/attendance-status";
import type { AppIcon } from "@/components/ui/Icon";

export type StatusKey = AttendanceStatusKey | "event";
export const STATUS_ICONS: Record<StatusKey, AppIcon> = {
  hadir: CircleCheck,
  telat: ClockWarning,
  izin: FileCheck,
  sakit: MedicalCross,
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
