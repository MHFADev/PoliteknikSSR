"use client";

import dynamic from "next/dynamic";
import styles from "@/styles/components/charts/AttendanceChart.module.css";
import type { AttendanceTrendPoint } from "./AttendanceChartInner";

export type { AttendanceTrendPoint };

// recharts hanya dimuat saat grafik dashboard dirender, bukan di First Load
// route admin/pembimbing. Placeholder setinggi chartWrapper (18rem) agar
// layout tidak melompat saat chunk tiba.
const AttendanceChartInner = dynamic(
  () =>
    import("./AttendanceChartInner").then((m) => m.AttendanceChartInner),
  {
    ssr: false,
    loading: () => (
      <div
        aria-busy="true"
        aria-label="Memuat grafik kehadiran"
        className={styles.chartWrapper}
      />
    ),
  },
);

export function AttendanceChart({ data }: { data: AttendanceTrendPoint[] }) {
  return <AttendanceChartInner data={data} />;
}
