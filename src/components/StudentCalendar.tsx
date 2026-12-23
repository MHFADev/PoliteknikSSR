"use client";

import { Calendar } from "./Calendar";
import styles from "@/styles/components/shared/StudentCalendar.module.css";

interface StudentCalendarProps {
  events: any[];
  records: any[];
  leaves: any[];
}

export default function StudentCalendar({ events, records, leaves }: StudentCalendarProps) {
  function getDayStatus(dayStr: string) {
    if (events.some((e: any) => e.event_date === dayStr && e.tipe === "libur")) {
      return { label: "Libur PKL", color: "bg-leaf-soft border-leaf", dot: "bg-leaf" };
    }
    const leave = leaves.find((l: any) => dayStr >= l.start_date && dayStr <= l.end_date);
    if (leave) {
      if (leave.type === "sakit") return { label: "Sakit", color: "bg-orange-50 border-orange-600", dot: "bg-orange-600" };
      if (leave.type === "izin") return { label: "Izin", color: "bg-sun-soft border-sun", dot: "bg-sun" };
    }
    const record = records.find((r: any) => r.scanned_at.slice(0, 10) === dayStr);
    if (record) {
      if (record.status === "hadir") {
        return { label: "Hadir", color: "bg-teal-bg border-teal", dot: "bg-teal" };
      }
      if (record.status === "telat") {
        return { label: "Telat", color: "bg-[#F3F4F6] border-[#6B7280]", dot: "bg-[#6B7280]" };
      }
      if (record.status === "alfa") {
        return { label: "Alfa", color: "bg-red-50 border-red-600", dot: "bg-red-600" };
      }
      return { label: record.status.charAt(0).toUpperCase() + record.status.slice(1), color: "bg-teal-bg border-teal", dot: "bg-teal" };
    }

    const today = new Date().toISOString().slice(0, 10);
    if (dayStr < today) {
      return { label: "Alfa", color: "bg-red-50 border-red-600", dot: "bg-red-600" };
    }
    return null;
  }

  return (
    <div className={styles.wrapper}>
      <Calendar events={events} getDayStatus={getDayStatus} />
    </div>
  );
}
