"use client";

import { Calendar } from "./Calendar";
import styles from "@/styles/components/shared/StudentCalendar.module.css";
import {
  ATTENDANCE_LEGEND_KEYS,
  ATTENDANCE_STATUS_META,
  recordStatusByWibDate,
  resolveStudentDayStatus,
  todayWib,
} from "@/lib/attendance-status";

interface StudentCalendarProps {
  events: any[];
  records: any[];
  leaves: any[];
  /** Hari aktif jadwal global (0=Minggu..6=Sabtu). */
  workDays?: number[];
  /** YYYY-MM-DD siswa bergabung; sebelum itu tidak alfa. */
  joinDate?: string | null;
}

export default function StudentCalendar({
  events,
  records,
  leaves,
  workDays = [1, 2, 3, 4, 5],
  joinDate = null,
}: StudentCalendarProps) {
  const todayStr = todayWib();
  const recordByDate = recordStatusByWibDate(records);
  const normalizedLeaves = leaves
    // Hanya izin/sakit/cuti yang disetujui yang mewarnai kalender;
    // data lama tanpa kolom status dianggap sudah tersaring query.
    .filter((l: any) => !l.status || l.status === "disetujui")
    .map((l: any) => ({
      startDate: l.startDate ?? l.start_date,
      endDate: l.endDate ?? l.end_date,
      type: l.type,
    }));

  function getDayStatus(dayStr: string) {
    return resolveStudentDayStatus({
      dateStr: dayStr,
      recordStatus: recordByDate.get(dayStr),
      leaves: normalizedLeaves,
      isLibur: events.some(
        (e: any) =>
          e.tipe === "libur" &&
          dayStr >= e.event_date &&
          dayStr <= (e.end_date ?? e.event_date),
      ),
      todayStr,
      joinDate,
      workDays,
    });
  }

  return (
    <div className={styles.wrapper}>
      <Calendar
        events={events}
        getDayStatus={getDayStatus}
        statusLegend={ATTENDANCE_LEGEND_KEYS.filter((key) => key !== "libur").map((key) => ({
          label: ATTENDANCE_STATUS_META[key].label,
          dot: ATTENDANCE_STATUS_META[key].dot,
          statusKey: key,
        }))}
      />
    </div>
  );
}
